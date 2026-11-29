import type { QueueHandler } from './types';

/**
 * Filas registradas. Vazio na Fase 0: cada fase adiciona seus consumidores
 * (Fase 2: docs_ingest; Fase 3: inbound, ai_inbound, media_process, outbox; Fase 4: reports; Fase 5: automations).
 */
export const handlers: QueueHandler[] = [];
