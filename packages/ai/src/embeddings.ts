/**
 * Provedores de embeddings (docs/INTEGRACOES.md §6). A dimensão é fixa no banco: vector(1024) — ADR-009.
 * Sem chave configurada, nenhum provedor é criado e o sistema segue com busca lexical (nunca simula vetores).
 */
export const EMBEDDING_DIMENSION = 1024;

export interface EmbeddingProvider {
  readonly model: string;
  readonly dimension: number;
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

export class VoyageEmbeddings implements EmbeddingProvider {
  readonly dimension = EMBEDDING_DIMENSION;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await this.fetchImpl('https://api.voyageai.com/v1/embeddings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        input: texts,
        model: this.model,
        input_type: kind,
        output_dimension: this.dimension,
      }),
    });
    if (!res.ok) throw new Error(`embeddings: HTTP ${res.status}`);
    const body = (await res.json()) as { data: { embedding: number[]; index: number }[] };
    const vectors = body.data.toSorted((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vectors.some((v) => v.length !== this.dimension))
      throw new Error('embeddings: dimensão inesperada');
    return vectors;
  }
}

/** Cria o provedor a partir do ambiente; `null` quando não configurado. */
export function embeddingProviderFromEnv(
  env: Record<string, string | undefined>,
): EmbeddingProvider | null {
  const provider = env.AI_EMBEDDING_PROVIDER ?? 'voyage';
  if (provider === 'voyage' && env.VOYAGE_API_KEY) {
    return new VoyageEmbeddings(env.VOYAGE_API_KEY, env.AI_EMBEDDING_MODEL ?? 'voyage-3.5');
  }
  return null;
}
