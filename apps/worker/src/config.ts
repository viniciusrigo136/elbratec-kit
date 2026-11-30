import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * Configuração do worker. Segredos vêm do ambiente do servidor (cofre do provedor), nunca do repositório.
 * Banco: role dedicado job_worker (só funções jobs_api). Storage: chave secreta apenas para BAIXAR arquivos.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL_JOB_WORKER: z.string().url().optional(),
  DATABASE_URL_AI_WORKER: z.string().url().optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  /** Chromium para gerar PDFs (opcional; sem ele o Playwright procura o navegador instalado). */
  CHROMIUM_PATH: z.string().min(1).optional(),
  /** clamd (ClamAV) para a verificação de arquivos; sem ele os arquivos ficam retidos em quarentena. */
  CLAMAV_HOST: z.string().min(1).optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().optional(),
  WORKER_POLL_MS: z.coerce.number().int().min(200).max(60000).default(2000),
  WORKER_VISIBILITY_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
});

export type WorkerConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  // Em desenvolvimento, lê o .env.local da raiz do monorepo (gerado por `pnpm env:local`)
  if (env.NODE_ENV !== 'production') {
    const file = resolve(import.meta.dirname ?? '.', '../../../.env.local');
    if (existsSync(file)) process.loadEnvFile(file);
  }
  return schema.parse(env);
}
