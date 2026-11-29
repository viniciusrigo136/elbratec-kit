import type { z } from 'zod';
import type { Logger } from '../logger';

/**
 * Contrato de um consumidor de fila pgmq (docs/INTEGRACOES.md §5).
 * Cada fila declara o schema do payload (validado antes do handler), o role de banco
 * que usa e o limite de tentativas; esgotado o limite, a mensagem vai para <fila>_dlq.
 */
export interface QueueHandler<Schema extends z.ZodTypeAny = z.ZodTypeAny> {
  queue:
    | 'inbound'
    | 'ai_inbound'
    | 'media_process'
    | 'docs_ingest'
    | 'outbox'
    | 'reports'
    | 'automations';
  role: 'ai_worker' | 'job_worker';
  payload: Schema;
  visibilityTimeoutSeconds: number;
  maxAttempts: number;
  /** Deve ser idempotente: pode rodar mais de uma vez para a mesma mensagem. */
  handle(payload: z.infer<Schema>, ctx: { logger: Logger; attempt: number }): Promise<void>;
}
