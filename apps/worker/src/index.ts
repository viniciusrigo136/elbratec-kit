import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { embeddingProviderFromEnv } from '@elbratec/ai';
import { loadConfig } from './config';
import { createLogger } from './logger';
import { processNextDoc } from './queues/docs-runner';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

async function main() {
  if (!config.DATABASE_URL_JOB_WORKER || !config.SUPABASE_URL || !config.SUPABASE_SECRET_KEY) {
    logger.error(
      'worker não configurado: defina DATABASE_URL_JOB_WORKER, SUPABASE_URL e SUPABASE_SECRET_KEY (veja .env.example)',
    );
    process.exitCode = 1;
    return;
  }
  const sql = postgres(config.DATABASE_URL_JOB_WORKER, {
    max: 4,
    idle_timeout: 30,
    prepare: false,
  });
  const storage = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false },
  });
  const embeddings = embeddingProviderFromEnv(process.env);
  logger.info('worker iniciado', {
    filas: ['docs_ingest'],
    embeddings: embeddings ? embeddings.model : 'não configurado (busca lexical apenas)',
  });

  let stopping = false;
  const stop = () => {
    stopping = true;
    logger.info('encerrando após a tarefa atual');
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  const once = process.argv.includes('--once');
  while (!stopping) {
    try {
      const worked = await processNextDoc({
        sql,
        storage,
        embeddings,
        logger,
        visibilitySeconds: config.WORKER_VISIBILITY_SECONDS,
        maxAttempts: config.WORKER_MAX_ATTEMPTS,
      });
      if (once && !worked) break;
      if (!worked) await new Promise((r) => setTimeout(r, config.WORKER_POLL_MS));
    } catch (e) {
      logger.error('erro no laço do worker', { error: String(e) });
      await new Promise((r) => setTimeout(r, config.WORKER_POLL_MS * 2));
    }
  }
  await sql.end({ timeout: 5 });
}

main().catch((e) => {
  logger.error('falha fatal', { error: String(e) });
  process.exit(1);
});
