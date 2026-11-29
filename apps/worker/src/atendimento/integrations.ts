import type { Sql } from 'postgres';
import type { EmbeddingProvider, LlmClient, VisionAnalyzer } from '@elbratec/ai';
import type { MetaCloudProvider } from '@elbratec/messaging';

/**
 * Informa o estado REAL das integrações (spec §21: nada simulado como ativo).
 * "configurada" = credenciais presentes; vira "ativa" só quando houver tráfego real confirmado.
 */
export async function reportIntegrations(
  sql: Sql,
  deps: {
    llm: LlmClient | null;
    embeddings: EmbeddingProvider | null;
    whatsapp: MetaCloudProvider | null;
    vision?: VisionAnalyzer | null;
    pdf?: boolean;
  },
) {
  const orgs = await sql<{ id: string }[]>`select jobs_api.organizations() as id`;
  for (const { id } of orgs) {
    await sql`select jobs_api.integration_report(${id}, 'worker', 'ativa', ${sql.json({ heartbeat: new Date().toISOString() })})`;
    await sql`select jobs_api.integration_report(${id}, 'ai_text', ${deps.llm ? 'configurada' : 'nao_configurada'},
      ${sql.json({ provider: deps.llm?.provider ?? null })})`;
    await sql`select jobs_api.integration_report(${id}, 'ai_embeddings', ${deps.embeddings ? 'configurada' : 'nao_configurada'},
      ${sql.json({ model: deps.embeddings?.model ?? null })})`;
    await sql`select jobs_api.integration_report(${id}, 'ai_vision', ${deps.vision ? 'configurada' : 'nao_configurada'},
      ${sql.json({ provider: deps.vision?.provider ?? null })})`;
    // Transcrição de áudio e quadros de vídeo: provedor ainda não decidido (D-03)
    await sql`select jobs_api.integration_report(${id}, 'ai_transcription', 'nao_configurada', ${sql.json({ motivo: 'provedor não definido (D-03)' })})`;
    await sql`select jobs_api.integration_report(${id}, 'whatsapp', ${deps.whatsapp ? 'configurada' : 'nao_configurada'}, ${sql.json({})})`;
  }
}
