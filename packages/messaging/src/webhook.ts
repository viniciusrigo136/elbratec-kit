/**
 * WhatsApp Business Cloud API (Meta): verificação de assinatura e leitura do webhook.
 * Só Web Crypto e tipos padrão: roda igual no Node (worker/testes) e no Deno (Edge Function).
 */

/** Compara em tempo constante (evita ataque por tempo de resposta). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Valida X-Hub-Signature-256 ("sha256=<hex>") = HMAC-SHA256(app secret, corpo bruto). */
export async function verifyMetaSignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!header?.startsWith('sha256=') || !appSecret) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)),
  );
  const hex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  return safeEqual(hex, header.slice('sha256='.length).toLowerCase());
}

export type InboundEvent =
  | {
      kind: 'message';
      externalId: string;
      phoneNumberId: string;
      from: string; // E.164 com +
      profileName: string | null;
      type:
        | 'text'
        | 'image'
        | 'audio'
        | 'video'
        | 'document'
        | 'interactive'
        | 'location'
        | 'reaction'
        | 'unsupported';
      text: string;
      mediaId: string | null;
      timestamp: string; // ISO
      raw: unknown;
    }
  | {
      kind: 'status';
      externalId: string;
      phoneNumberId: string;
      messageId: string;
      status: 'sent' | 'delivered' | 'read' | 'failed';
      error: string | null;
      raw: unknown;
    };

const KNOWN_TYPES = new Set([
  'text',
  'image',
  'audio',
  'video',
  'document',
  'interactive',
  'location',
  'reaction',
]);

/** Converte o payload da Meta em eventos normalizados (um por mensagem/status). Ignora o que não reconhece. */
export function parseMetaWebhook(payload: unknown): InboundEvent[] {
  const out: InboundEvent[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries as { changes?: { value?: Record<string, unknown> }[] }[]) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const phoneNumberId = String(
        (value.metadata as { phone_number_id?: string })?.phone_number_id ?? '',
      );
      const contacts = (value.contacts as { wa_id?: string; profile?: { name?: string } }[]) ?? [];
      for (const m of (value.messages as Record<string, unknown>[]) ?? []) {
        const type = String(m.type ?? 'unsupported');
        const t = (KNOWN_TYPES.has(type) ? type : 'unsupported') as Extract<
          InboundEvent,
          { kind: 'message' }
        >['type'];
        const media = (m[type] as { id?: string; caption?: string } | undefined) ?? undefined;
        const interactive = m.interactive as
          { button_reply?: { title?: string }; list_reply?: { title?: string } } | undefined;
        const text =
          t === 'text'
            ? String((m.text as { body?: string })?.body ?? '')
            : t === 'interactive'
              ? String(interactive?.button_reply?.title ?? interactive?.list_reply?.title ?? '')
              : String(media?.caption ?? '');
        const from = String(m.from ?? '');
        out.push({
          kind: 'message',
          externalId: String(m.id),
          phoneNumberId,
          from: from.startsWith('+') ? from : `+${from}`,
          profileName: contacts.find((c) => c.wa_id === from)?.profile?.name ?? null,
          type: t,
          text,
          mediaId: ['image', 'audio', 'video', 'document'].includes(t) ? (media?.id ?? null) : null,
          timestamp: new Date(Number(m.timestamp ?? Date.now() / 1000) * 1000).toISOString(),
          raw: m,
        });
      }
      for (const s of (value.statuses as Record<string, unknown>[]) ?? []) {
        const status = String(s.status);
        if (!['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
        const errors = (s.errors as { title?: string; message?: string }[]) ?? [];
        out.push({
          kind: 'status',
          externalId: `${s.id}:${status}`,
          phoneNumberId,
          messageId: String(s.id),
          status: status as 'sent' | 'delivered' | 'read' | 'failed',
          error: errors.length ? (errors[0]?.message ?? errors[0]?.title ?? 'erro') : null,
          raw: s,
        });
      }
    }
  }
  return out;
}
