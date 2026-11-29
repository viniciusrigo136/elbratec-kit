import type { Sql } from 'postgres';
import { MetaSendError, type MetaCloudProvider } from '@elbratec/messaging';
import type { Logger } from '../logger';

interface Claimed {
  outbox_id: string;
  channel: string;
  to_ref: string;
  body: string;
  msg_type: string;
  window_open: boolean;
}

/**
 * Despacha a fila de saída. A revalidação do controle (IA × humano) acontece no banco, em outbox_claim,
 * dentro da mesma transação que reserva o item (ADR-004).
 */
export async function dispatchOutbox(
  sql: Sql,
  whatsapp: MetaCloudProvider | null,
  logger: Logger,
): Promise<number> {
  const items = await sql<Claimed[]>`select * from jobs_api.outbox_claim(20)`;
  for (const it of items) {
    if (it.channel === 'portal') {
      // Portal: a mensagem já está no banco e o cliente a vê pela tela (tempo real)
      await sql`select jobs_api.outbox_result(${it.outbox_id}, true, 'portal', null, null, false)`;
      continue;
    }
    if (!whatsapp) {
      await sql`select jobs_api.outbox_result(${it.outbox_id}, false, null, null, 'WhatsApp não configurado: mensagem não enviada', false)`;
      continue;
    }
    if (!it.window_open) {
      await sql`select jobs_api.outbox_result(${it.outbox_id}, false, null, null,
        'Fora da janela de 24 h do WhatsApp: use um modelo aprovado', false)`;
      continue;
    }
    try {
      const { providerMessageId } = await whatsapp.sendText(it.to_ref, it.body);
      await sql`select jobs_api.outbox_result(${it.outbox_id}, true, 'meta', ${providerMessageId}, null, false)`;
    } catch (e) {
      const retry = e instanceof MetaSendError ? e.retryable : true;
      await sql`select jobs_api.outbox_result(${it.outbox_id}, false, null, null, ${String(e instanceof Error ? e.message : e)}, ${retry})`;
      logger.warn('envio falhou', { outbox_id: it.outbox_id, retry });
    }
  }
  return items.length;
}
