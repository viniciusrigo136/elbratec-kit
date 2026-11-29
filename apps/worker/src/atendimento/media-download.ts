import { createHash } from 'node:crypto';
import type { Sql } from 'postgres';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MetaSendError, type MetaCloudProvider } from '@elbratec/messaging';
import type { Logger } from '../logger';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
};

/**
 * Baixa mídias recebidas pelo WhatsApp para o Storage privado (bucket evidence) e liga à mensagem.
 * Sem WhatsApp configurado não há o que baixar: as mensagens mostram o tipo recebido e a equipe vê o motivo.
 */
export async function downloadPendingMedia(
  deps: { sql: Sql; storage: SupabaseClient; whatsapp: MetaCloudProvider | null; logger: Logger },
  limit = 5,
): Promise<number> {
  const { sql, storage, whatsapp, logger } = deps;
  if (!whatsapp) return 0;
  const pending = await sql<{ message_id: string; provider_media_id: string; type: string }[]>`
    select * from jobs_api.media_pending(${limit})`;
  let done = 0;
  for (const p of pending) {
    let attachmentId: string | null = null;
    try {
      const media = await whatsapp.downloadMedia(p.provider_media_id);
      const sha = createHash('sha256').update(media.bytes).digest('hex');
      const name = `${p.type}-${p.message_id.slice(0, 8)}.${EXT[media.mimeType] ?? 'bin'}`;
      const [reg] = await sql<{ attachment_id: string; bucket: string; storage_path: string }[]>`
        select * from jobs_api.inbound_media_register(${p.message_id}, ${name}, ${media.mimeType}, ${media.bytes.byteLength}, ${sha})`;
      attachmentId = reg!.attachment_id;
      const { error } = await storage.storage
        .from(reg!.bucket)
        .upload(reg!.storage_path, media.bytes, { contentType: media.mimeType, upsert: false });
      if (error && !/exists/i.test(error.message)) throw new Error(error.message);
      await sql`select jobs_api.inbound_media_done(${attachmentId}, true)`;
      done++;
    } catch (e) {
      const retryable = e instanceof MetaSendError ? e.retryable : true;
      logger.warn('mídia do WhatsApp não baixada', {
        message_id: p.message_id,
        retryable,
        error: String((e as Error).message),
      });
      if (attachmentId && !retryable)
        await sql`select jobs_api.inbound_media_done(${attachmentId}, false, ${String((e as Error).message)})`;
    }
  }
  return done;
}
