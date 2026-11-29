/**
 * Envio pela WhatsApp Business Cloud API. Sem credenciais o adaptador não é criado (nada simulado).
 * Regras da Meta (janela de 24 h, modelos aprovados) conferidas antes do envio pelo dispatcher.
 */
export interface MetaConfig {
  accessToken: string;
  phoneNumberId: string;
  graphVersion: string;
}

export class MetaSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export class MetaCloudProvider {
  constructor(
    readonly cfg: MetaConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  downloadMedia(mediaId: string) {
    return downloadMetaMedia(this.cfg, mediaId, this.fetchImpl);
  }

  async sendText(toE164: string, body: string): Promise<{ providerMessageId: string }> {
    const res = await this.fetchImpl(
      `https://graph.facebook.com/${this.cfg.graphVersion}/${this.cfg.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toE164.replace(/^\+/, ''),
          type: 'text',
          text: { preview_url: false, body },
        }),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !json.messages?.[0]?.id) {
      // 429 e 5xx podem ser repetidos; 4xx (número inválido, fora da janela) não
      const retryable = res.status === 429 || res.status >= 500;
      throw new MetaSendError(json.error?.message ?? `HTTP ${res.status}`, retryable);
    }
    return { providerMessageId: json.messages[0].id };
  }
}

/** Mídia recebida: a Meta devolve uma URL temporária que exige o mesmo token. */
export interface DownloadedMedia {
  bytes: Uint8Array;
  mimeType: string;
}

export async function downloadMetaMedia(
  cfg: Pick<MetaConfig, 'accessToken' | 'graphVersion'>,
  mediaId: string,
  fetchImpl: typeof fetch = fetch,
  maxBytes = 50 * 1024 * 1024,
): Promise<DownloadedMedia> {
  if (!/^[0-9]{5,30}$/.test(mediaId)) throw new MetaSendError('id de mídia inválido', false);
  const auth = { Authorization: `Bearer ${cfg.accessToken}` };
  const meta = await fetchImpl(`https://graph.facebook.com/${cfg.graphVersion}/${mediaId}`, {
    headers: auth,
  });
  const info = (await meta.json().catch(() => ({}))) as {
    url?: string;
    mime_type?: string;
    file_size?: number;
  };
  if (!meta.ok || !info.url)
    throw new MetaSendError(
      `mídia indisponível (HTTP ${meta.status})`,
      meta.status === 429 || meta.status >= 500,
    );
  if ((info.file_size ?? 0) > maxBytes) throw new MetaSendError('mídia acima do limite', false);
  // A URL devolvida precisa ser da Meta (evita seguir endereço arbitrário com o token)
  const host = new URL(info.url).hostname;
  if (!/(^|\.)(fbcdn\.net|fbsbx\.com|facebook\.com|whatsapp\.net)$/.test(host))
    throw new MetaSendError('URL de mídia inesperada', false);
  const file = await fetchImpl(info.url, { headers: auth });
  if (!file.ok)
    throw new MetaSendError(
      `download falhou (HTTP ${file.status})`,
      file.status === 429 || file.status >= 500,
    );
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new MetaSendError('mídia acima do limite', false);
  return { bytes, mimeType: (info.mime_type ?? 'application/octet-stream').split(';')[0]!.trim() };
}

export function metaProviderFromEnv(
  env: Record<string, string | undefined>,
): MetaCloudProvider | null {
  if (env.WHATSAPP_PROVIDER === 'disabled') return null;
  if (
    !env.WHATSAPP_ACCESS_TOKEN ||
    !env.WHATSAPP_PHONE_NUMBER_ID ||
    !env.WHATSAPP_GRAPH_API_VERSION
  )
    return null;
  return new MetaCloudProvider({
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    graphVersion: env.WHATSAPP_GRAPH_API_VERSION,
  });
}
