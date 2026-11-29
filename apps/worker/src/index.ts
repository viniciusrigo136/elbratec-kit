import { loadConfig } from './config';
import { createLogger } from './logger';
import { handlers } from './queues/registry';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

function main() {
  if (handlers.length === 0) {
    logger.info('worker iniciado sem filas registradas (Fase 0); encerrando', {
      env: config.NODE_ENV,
    });
    return;
  }
  if (!config.DATABASE_URL_JOB_WORKER && !config.DATABASE_URL_AI_WORKER) {
    logger.error(
      'banco não configurado: defina DATABASE_URL_JOB_WORKER e/ou DATABASE_URL_AI_WORKER',
    );
    process.exitCode = 1;
    return;
  }
  // Consumo pgmq implementado na Fase 2/3 (read com visibility timeout, archive, DLQ).
  logger.info('filas registradas', { queues: handlers.map((h) => h.queue) });
}

main();
