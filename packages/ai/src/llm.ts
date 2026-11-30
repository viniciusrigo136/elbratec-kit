import Anthropic from '@anthropic-ai/sdk';

export interface LlmRequest {
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools: Anthropic.Beta.BetaTool[];
  /** Saída estruturada (JSON Schema) em vez de ferramentas. */
  outputSchema?: Record<string, unknown>;
}

export interface LlmConfig {
  model: string;
  maxTokens: number;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Fallback do lado do servidor em caso de recusa ("default" = roteamento pela categoria) */
  fallbacks: 'default' | null;
}

/** Fronteira com o provedor. Produção: AnthropicLlm. Testes: implementação roteirizada marcada como mock. */
export interface LlmClient {
  readonly provider: string;
  create(req: LlmRequest, cfg: LlmConfig): Promise<Anthropic.Beta.BetaMessage>;
}

export class AnthropicLlm implements LlmClient {
  readonly provider = 'anthropic';
  constructor(private readonly client: Anthropic = new Anthropic()) {}

  create(req: LlmRequest, cfg: LlmConfig) {
    return this.client.beta.messages.create({
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      // Prompt de sistema estável e cacheado; o contexto variável vai numa mensagem de sistema no fim
      system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
      messages: req.messages,
      ...(req.tools.length ? { tools: req.tools } : {}),
      output_config: {
        effort: cfg.effort,
        ...(req.outputSchema
          ? { format: { type: 'json_schema' as const, schema: req.outputSchema } }
          : {}),
      },
      ...(cfg.fallbacks
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: cfg.fallbacks }
        : {}),
    });
  }
}

/** Cria o cliente se houver credencial; `null` = IA não configurada (nada é simulado). */
export function llmFromEnv(env: Record<string, string | undefined>): LlmClient | null {
  if ((env.AI_TEXT_PROVIDER ?? 'anthropic') !== 'anthropic') return null;
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return null;
  return new AnthropicLlm(new Anthropic());
}

/** Erros que valem nova tentativa pela fila (limite de taxa, falha do provedor, rede) */
export function isRetryableLlmError(e: unknown): boolean {
  return (
    e instanceof Anthropic.RateLimitError ||
    e instanceof Anthropic.InternalServerError ||
    e instanceof Anthropic.APIConnectionError ||
    (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 408))
  );
}
