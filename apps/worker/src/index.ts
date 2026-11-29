import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { embeddingProviderFromEnv, llmFromEnv } from '@elbratec/ai';
import { metaProviderFromEnv } from '@elbratec/messaging';
import { loadConfig } from './config';
import { createLogger } from './logger';
import { processNextDoc } from './queues/docs-runner';
import { processOne, type QueueMsg } from './queues/loop';
import { processWebhookEvent } from './atendimento/inbound';
import { handleAiTurn } from './atendimento/ai-turn';
import { dispatchOutbox } from './atendimento/outbox';
import { reportIntegrations } from './atendimento/integrations';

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
  logger.info('worker iniciado', {
    filas: ['docs_ingest', 'inbound', 'ai_inbound', 'outbox'],
    ia: llm ? llm.provider : 'não configurada (conversas vão para atendentes)',
    whatsapp: whatsapp ? 'configurado' : 'não configurado',
    embeddings: embeddings ? embeddings.model : 'não configurado (busca lexical)',
  });
  await reportIntegrations(jobSql, { llm, embeddings, whatsapp });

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
    outbox: async () => (await dispatchOutbox(jobSql, whatsapp, logger)) > 0,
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
        if (!worked) await sleep(name === 'outbox' ? 1000 : config.WORKER_POLL_MS);
      } catch (e) {
        logger.error(`erro no laço ${name}`, { error: String(e) });
        await sleep(config.WORKER_POLL_MS * 2);
      }
    }
  });
  const heartbeat = setInterval(
    () => reportIntegrations(jobSql, { llm, embeddings, whatsapp }).catch(() => undefined),
    5 * 60_000,
  );
  await Promise.all(loops);
  clearInterval(heartbeat);
  await Promise.all([jobSql.end({ timeout: 5 }), aiSql.end({ timeout: 5 })]);
}

main().catch((e) => {
  logger.error('falha fatal', { error: String(e) });
  process.exit(1);
});
