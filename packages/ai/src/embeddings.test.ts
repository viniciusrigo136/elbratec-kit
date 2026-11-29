import { describe, expect, it } from 'vitest';
import { embeddingProviderFromEnv, VoyageEmbeddings, EMBEDDING_DIMENSION } from './embeddings';

describe('embeddings', () => {
  it('sem chave não cria provedor (nada é simulado)', () => {
    expect(embeddingProviderFromEnv({})).toBeNull();
  });
  it('ordena pelo índice e valida a dimensão', async () => {
    const vec = (n: number) => Array.from({ length: EMBEDDING_DIMENSION }, () => n);
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { index: 1, embedding: vec(2) },
            { index: 0, embedding: vec(1) },
          ],
        }),
      )) as typeof fetch;
    const p = new VoyageEmbeddings('chave-de-teste', 'modelo-teste', fakeFetch);
    const out = await p.embed(['a', 'b'], 'document');
    expect(out[0]?.[0]).toBe(1);
    expect(out[1]?.[0]).toBe(2);
  });
  it('rejeita dimensão diferente da do banco', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 2, 3] }] }))) as typeof fetch;
    await expect(new VoyageEmbeddings('k', 'm', fakeFetch).embed(['a'], 'query')).rejects.toThrow(
      /dimensão/,
    );
  });
});
