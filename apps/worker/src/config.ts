import { z } from 'zod';

/**
 * Configuração do worker. Segredos vêm do ambiente do servidor (cofre do provedor),
 * nunca do repositório. Conexões usam roles dedicados (ai_worker, job_worker), não service_role.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL_AI_WORKER: z.string().url().optional(),
  DATABASE_URL_JOB_WORKER: z.string().url().optional(),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(4),
});

export type WorkerConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  return schema.parse(env);
}
