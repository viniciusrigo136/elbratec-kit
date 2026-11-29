import { z } from 'zod';
import type { Sql } from 'postgres';
import { parseMetaWebhook } from '@elbratec/messaging';
import type { Logger } from '../logger';

export const InboundPayload = z.object({ webhook_event_id: z.string().uuid() });

interface WebhookRow {
  id: string;
  provider: string;
  payload: unknown;
  processed_at: string | null;
}

/** Evento do webhook (já validado e gravado pela Edge Function) → mensagens/status no banco. Idempotente. */
export async function processWebhookEvent(sql: Sql, payload: unknown, logger: Logger) {
  const { webhook_event_id } = InboundPayload.parse(payload);
  const [ev] = await sql<WebhookRow[]>`select * from jobs_api.webhook_event(${webhook_event_id})`;
  if (!ev || ev.processed_at) return;
  const problems: string[] = [];
  for (const item of parseMetaWebhook(ev.payload)) {
    if (item.kind === 'status') {
      await sql`select jobs_api.message_status('meta', ${item.messageId}, ${item.status}, ${item.error})`;
      continue;
    }
    const [org] = await sql<
      { org: string | null }[]
    >`select jobs_api.org_for_whatsapp_number(${item.phoneNumberId}) as org`;
    if (!org?.org) {
      problems.push(`número ${item.phoneNumberId} não vinculado a nenhuma organização`);
      continue;
    }
    // Mídia: o tipo e a legenda são registrados; o download e a análise entram na Fase 4
    const body = item.text;
    const [r] = await sql<{ r: { duplicate: boolean; risk: string[] } }[]>`
      select jobs_api.inbound_message(${org.org}, 'whatsapp', ${item.from}, ${item.profileName}, ${item.type}, ${body},
                                      'meta', ${item.externalId}, ${item.timestamp}) as r`;
    if (r?.r.risk?.length)
      logger.warn('risco detectado em mensagem recebida', { categorias: r.r.risk });
  }
  await sql`select jobs_api.webhook_done(${webhook_event_id}, ${problems.length ? problems.join('; ') : null})`;
}
