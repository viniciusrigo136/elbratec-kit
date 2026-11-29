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
    private readonly cfg: MetaConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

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
