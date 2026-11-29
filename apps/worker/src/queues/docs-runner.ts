import type { Sql } from 'postgres';
import type { Logger } from '../logger';
import { DocsIngestPayload, ingestDocumentVersion, type IngestDeps } from '../docs/ingest';

interface Msg {
  msg_id: string;
  read_ct: number;
  message: unknown;
}

/**
 * Consumidor da fila docs_ingest (pgmq): lê com tempo de visibilidade, processa, arquiva.
 * Falha: a mensagem volta à fila quando o tempo expira; após o limite de tentativas vai para docs_ingest_dlq.
 */
export async function processNextDoc(
  deps: IngestDeps & { sql: Sql; logger: Logger; visibilitySeconds: number; maxAttempts: number },
): Promise<boolean> {
  const { sql, logger } = deps;
  const [msg] = await sql<Msg[]>`select * from jobs_api.docs_read(${deps.visibilitySeconds}, 1)`;
  if (!msg) return false;

  const parsed = DocsIngestPayload.safeParse(msg.message);
  if (!parsed.success) {
    await sql`select jobs_api.job_finish(${msg.msg_id}, false, 'payload inválido', true)`;
    logger.error('mensagem inválida enviada para a fila de falhas', { msg_id: msg.msg_id });
    return true;
  }

  await sql`select jobs_api.job_started(${msg.msg_id})`;
  try {
    await ingestDocumentVersion(parsed.data, deps);
    await sql`select jobs_api.job_finish(${msg.msg_id}, true)`;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const dead = msg.read_ct >= deps.maxAttempts;
    await sql`select jobs_api.docs_set_status(${parsed.data.version_id}, 'erro', ${dead ? `Falhou ${msg.read_ct} vezes: ${error}` : `Tentativa ${msg.read_ct} falhou, será repetida: ${error}`})`;
    await sql`select jobs_api.job_finish(${msg.msg_id}, false, ${error}, ${dead})`;
    logger.error('falha ao processar documento', {
      version_id: parsed.data.version_id,
      attempt: msg.read_ct,
      dead,
      error,
    });
  }
  return true;
}
