import { z } from 'zod';
import type { Sql } from 'postgres';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EmbeddingProvider } from '@elbratec/ai';
import type { Logger } from '../logger';
import { extractPages } from './extract';
import { chunkPages, contextHeader } from './chunk';
import { detectDiscrepancies } from './discrepancies';

export const DocsIngestPayload = z.object({ version_id: z.string().uuid(), reason: z.string() });
export type DocsIngestPayload = z.infer<typeof DocsIngestPayload>;

export interface IngestDeps {
  sql: Sql;
  storage: SupabaseClient;
  embeddings: EmbeddingProvider | null;
  logger: Logger;
}

interface VersionInfo {
  version_id: string;
  bucket: string;
  storage_path: string;
  file_name: string;
  title: string;
  power_range: string | null;
}

/** Processa uma versão de documento. Idempotente: reprocessar substitui o resultado anterior. */
export async function ingestDocumentVersion(
  { version_id }: DocsIngestPayload,
  deps: IngestDeps,
): Promise<{ pages: number; chunks: number; discrepancies: number }> {
  const { sql, storage, embeddings, logger } = deps;
  const [info] = await sql<VersionInfo[]>`select * from jobs_api.docs_version_info(${version_id})`;
  if (!info) throw new Error('versão não encontrada ou upload não concluído');

  await sql`select jobs_api.docs_set_status(${version_id}, 'extraindo')`;
  const { data, error } = await storage.storage.from(info.bucket).download(info.storage_path);
  if (error || !data) throw new Error(`download falhou: ${error?.message ?? 'sem dados'}`);
  const pages = await extractPages(new Uint8Array(await data.arrayBuffer()));

  await sql`select jobs_api.docs_set_status(${version_id}, 'indexando')`;
  const chunks = chunkPages(pages);
  const discrepancies = detectDiscrepancies({
    fileName: info.file_name,
    title: info.title,
    powerRange: info.power_range,
    pages,
  });

  await sql`select jobs_api.docs_save_result(
    ${version_id},
    ${sql.json(pages as never)},
    ${sql.json(chunks as never)},
    ${sql.json(discrepancies as never)},
    ${embeddings ? 'pendente' : 'nao_configurado'}
  )`;
  logger.info('documento indexado', {
    version_id,
    pages: pages.length,
    chunks: chunks.length,
    discrepancies: discrepancies.length,
  });

  if (embeddings) await embedVersion(version_id, info.title, chunks, deps);
  return { pages: pages.length, chunks: chunks.length, discrepancies: discrepancies.length };
}

async function embedVersion(
  versionId: string,
  title: string,
  chunks: ReturnType<typeof chunkPages>,
  deps: IngestDeps,
) {
  const { sql, embeddings, logger } = deps;
  if (!embeddings) return;
  try {
    const byContent = new Map(chunks.map((c) => [c.content, c]));
    for (;;) {
      const batch = await sql<
        { id: string; content: string }[]
      >`select * from jobs_api.docs_chunks_without_embedding(${versionId}, 64)`;
      if (batch.length === 0) break;
      const inputs = batch.map((b) => {
        const c = byContent.get(b.content);
        return c ? `${contextHeader(title, c)}\n${b.content}` : b.content;
      });
      const vectors = await embeddings.embed(inputs, 'document');
      const items = batch.map((b, i) => ({ id: b.id, embedding: `[${vectors[i]!.join(',')}]` }));
      await sql`select jobs_api.docs_save_embeddings(${sql.json(items as never)}, ${embeddings.model})`;
    }
    await sql`select jobs_api.docs_set_embedding_status(${versionId}, 'concluido')`;
  } catch (e) {
    // Busca lexical continua funcionando; o erro fica visível na tela de documentos
    logger.error('embeddings falharam', { version_id: versionId, error: String(e) });
    await sql`select jobs_api.docs_set_embedding_status(${versionId}, 'erro')`;
  }
}
