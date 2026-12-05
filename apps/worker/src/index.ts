import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { embeddingProviderFromEnv, llmFromEnv, visionFromEnv } from '@elbratec/ai';
import { metaProviderFromEnv } from '@elbratec/messaging';
import { loadConfig } from './config';
import { createLogger } from './logger';
import { processNextDoc } from './queues/docs-runner';
import { processOne, type QueueMsg } from './queues/loop';
import { processWebhookEvent } from './atendimento/inbound';
import { handleAiTurn } from './atendimento/ai-turn';
import { handleSuggestion } from './atendimento/suggest';
import { handleDecisionDraft } from './garantia/decision-draft';
import { dispatchOutbox } from './atendimento/outbox';
import { reportIntegrations } from './atendimento/integrations';
import { downloadPendingMedia } from './atendimento/media-download';
import { analyzeAttachment } from './diagnostico/media';
import { chromiumRenderer, generateReport } from './diagnostico/report';
import { antivirusFromEnv } from './seguranca/clamav';
import { scanAttachment } from './seguranca/scan';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

async function main() {
  if (
    !config.DATABASE_URL_JOB_WORKER ||
    !config.DATABASE_URL_AI_WORKER ||
    !config.SUPABASE_URL ||
    !config.SUPABASE_SECRET_KEY
  ) {
    logger.error(
      'worker não configurado: defina DATABASE_URL_JOB_WORKER, DATABASE_URL_AI_WORKER, SUPABASE_URL e SUPABASE_SECRET_KEY (veja .env.example)',
    );
    process.exitCode = 1;
    return;
  }
  // Dois papéis de banco: job_worker (documentos, entrada, saída) e ai_worker (só ai_api)
  const jobSql = postgres(config.DATABASE_URL_JOB_WORKER, {
    max: 4,
    idle_timeout: 30,
    prepare: false,
  });
  const aiSql = postgres(config.DATABASE_URL_AI_WORKER, {
    max: 4,
    idle_timeout: 30,
    prepare: false,
  });
  const storage = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false },
  });
  const embeddings = embeddingProviderFromEnv(process.env);
  const llm = llmFromEnv(process.env);
  const whatsapp = metaProviderFromEnv(process.env);
  const vision = visionFromEnv(process.env);
  const pdf = await chromiumRenderer(config.CHROMIUM_PATH);
  const antivirus = antivirusFromEnv(process.env);
  // Antivírus configurado e respondendo: libera o que ficou retido enquanto estava fora
  const avVersion = antivirus ? await antivirus.version().catch(() => null) : null;
  if (avVersion) await jobSql`select jobs_api.scan_requeue_pending()`;
  logger.info('worker iniciado', {
    filas: [
      'docs_ingest',
      'inbound',
      'ai_inbound',
      'ai_suggest',
      'decision_draft',
      'outbox',
      'file_scan',
      'media_process',
      'reports',
      'whatsapp_media',
      'security_audit',
      'sla_e_manutencao',
    ],
    visao: vision ? vision.provider : 'não configurada (análise humana)',
    antivirus:
      avVersion ??
      (antivirus ? 'configurado, sem resposta' : 'não configurado (arquivos ficam retidos)'),
    pdf: pdf ? 'disponível' : 'indisponível (Chromium não encontrado)',
    ia: llm ? llm.provider : 'não configurada (conversas vão para atendentes)',
    whatsapp: whatsapp ? 'configurado' : 'não configurado',
    embeddings: embeddings ? embeddings.model : 'não configurado (busca lexical)',
  });
  await reportIntegrations(jobSql, { llm, embeddings, whatsapp, vision, antivirus, avVersion });

  let stopping = false;
  const stop = () => {
    stopping = true;
    logger.info('encerrando após as tarefas em andamento');
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  const once = process.argv.includes('--once');
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const max = config.WORKER_MAX_ATTEMPTS;

  let lastSlaTick = 0;
  const steps: Record<string, () => Promise<boolean>> = {
    docs: () =>
      processNextDoc({
        sql: jobSql,
        storage,
        embeddings,
        logger,
        visibilitySeconds: config.WORKER_VISIBILITY_SECONDS,
        maxAttempts: max,
      }),
    inbound: () =>
      processOne({
        name: 'inbound',
        maxAttempts: max,
        logger,
        read: async () =>
          (await jobSql<QueueMsg[]>`select * from jobs_api.queue_read('inbound', 60, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await jobSql`select jobs_api.queue_finish('inbound', ${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => processWebhookEvent(jobSql, m.message, logger),
      }),
    ai: () =>
      processOne({
        name: 'ai_inbound',
        maxAttempts: max,
        logger,
        read: async () => (await aiSql<QueueMsg[]>`select * from ai_api.queue_read(180, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await aiSql`select ai_api.queue_finish(${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => handleAiTurn(aiSql, llm, m.message, logger),
        // Esgotou as tentativas (ex.: provedor fora do ar): conversa vai para humanos, com o motivo
        onDead: async (m, error) => {
          const c = (m.message as { conversation_id?: string }).conversation_id;
          if (c)
            await aiSql`select ai_api.unavailable(${c}, ${'provedor de IA indisponível: ' + error.slice(0, 200)})`;
        },
      }),
    suggest: () =>
      processOne({
        name: 'ai_suggest',
        maxAttempts: max,
        logger,
        read: async () => (await aiSql<QueueMsg[]>`select * from ai_api.suggest_read(180, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await aiSql`select ai_api.suggest_finish(${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => handleSuggestion(aiSql, llm, m.message, logger),
      }),
    decision_draft: () =>
      processOne({
        name: 'decision_draft',
        maxAttempts: max,
        logger,
        read: async () =>
          (await aiSql<QueueMsg[]>`select * from ai_api.decision_draft_read(120, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await aiSql`select ai_api.decision_draft_finish(${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => handleDecisionDraft(aiSql, llm, m.message, logger),
      }),
    sla: async () => {
      // Relógio do SLA: no máximo uma rodada por minuto (alertas, violações, escalonamentos, automações)
      if (Date.now() - lastSlaTick < 60_000) return false;
      lastSlaTick = Date.now();
      const [r] = await jobSql<{ r: Record<string, number> }[]>`select jobs_api.sla_tick() as r`;
      const [m] = await jobSql<
        { r: Record<string, number> }[]
      >`select jobs_api.maintenance_tick() as r`;
      const counts = { ...(r?.r ?? {}), ...(m?.r ?? {}) };
      if (Object.values(counts).some((n) => n > 0)) logger.info('sla e manutenção', counts);
      return false;
    },
    outbox: async () => (await dispatchOutbox(jobSql, whatsapp, logger)) > 0,
    scan: () =>
      processOne({
        name: 'file_scan',
        maxAttempts: max,
        logger,
        read: async () =>
          (await jobSql<QueueMsg[]>`select * from jobs_api.queue_read('file_scan', 120, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await jobSql`select jobs_api.queue_finish('file_scan', ${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => scanAttachment({ sql: jobSql, storage, antivirus, logger }, m.message),
        onDead: async (m, error) => {
          const a = (m.message as { attachment_id?: string }).attachment_id;
          if (a)
            await jobSql`select jobs_api.scan_result(${a}, 'erro', ${antivirus?.engine ?? 'nenhum'}, ${null}, ${[error.slice(0, 200)]},
                                                     ${null}, ${null}, ${jobSql.json({})}, ${0})`;
        },
      }),
    security_audit: async () => {
      // Copia o log do Supabase Auth (logins, autenticadores) a cada rodada ociosa; barato e idempotente
      const [r] = await jobSql<{ n: number }[]>`select jobs_api.security_audit_sync() as n`;
      return (r?.n ?? 0) > 0;
    },
    whatsapp_media: async () =>
      (await downloadPendingMedia({ sql: jobSql, storage, whatsapp, logger })) > 0,
    media: () =>
      processOne({
        name: 'media_process',
        maxAttempts: max,
        logger,
        read: async () => (await aiSql<QueueMsg[]>`select * from ai_api.media_read(300, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await aiSql`select ai_api.media_finish(${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => analyzeAttachment({ sql: aiSql, storage, vision, logger }, m.message),
        onDead: async (m, error) => {
          const a = (m.message as { attachment_id?: string }).attachment_id;
          if (a)
            await aiSql`select ai_api.attachment_analysis_status(${a}, 'erro', ${error.slice(0, 300)})`;
        },
      }),
    reports: () =>
      processOne({
        name: 'reports',
        maxAttempts: max,
        logger,
        read: async () =>
          (await jobSql<QueueMsg[]>`select * from jobs_api.queue_read('reports', 180, 1)`)[0],
        finish: async (id, ok, err, dead) => {
          await jobSql`select jobs_api.queue_finish('reports', ${id}, ${ok}, ${err}, ${dead})`;
        },
        handle: (m) => generateReport({ sql: jobSql, storage, render: pdf, logger }, m.message),
        onDead: async (m, error) => {
          const r = (m.message as { report_id?: string }).report_id;
          if (r)
            await jobSql`select jobs_api.report_done(${r}, ${null}, false, ${error.slice(0, 300)})`;
        },
      }),
  };

  if (once) {
    // Execução única (testes e manutenção): rodadas sequenciais até nenhuma fila ter trabalho
    for (let round = 0; round < 50; round++) {
      let worked = false;
      for (const step of Object.values(steps)) worked = (await step()) || worked;
      if (!worked) break;
    }
    await Promise.all([jobSql.end({ timeout: 5 }), aiSql.end({ timeout: 5 })]);
    return;
  }

  // Cada fila em seu próprio laço: uma fila lenta (documento grande) não segura o atendimento
  const loops = Object.entries(steps).map(async ([name, step]) => {
    while (!stopping) {
      try {
        const worked = await step();
        if (!worked)
          await sleep(
            name === 'outbox'
              ? 1000
              : name === 'whatsapp_media'
                ? config.WORKER_POLL_MS * 5
                : config.WORKER_POLL_MS,
          );
      } catch (e) {
        logger.error(`erro no laço ${name}`, { error: String(e) });
        await sleep(config.WORKER_POLL_MS * 2);
      }
    }
  });
  const heartbeat = setInterval(async () => {
    const v = antivirus ? await antivirus.version().catch(() => null) : null;
    await reportIntegrations(jobSql, {
      llm,
      embeddings,
      whatsapp,
      vision,
      antivirus,
      avVersion: v,
    }).catch(() => undefined);
  }, 5 * 60_000);
  await Promise.all(loops);
  clearInterval(heartbeat);
  await Promise.all([jobSql.end({ timeout: 5 }), aiSql.end({ timeout: 5 })]);
}

main().catch((e) => {
  logger.error('falha fatal', { error: String(e) });
  process.exit(1);
});
