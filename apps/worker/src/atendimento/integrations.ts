import type { Sql } from 'postgres';
import type { EmbeddingProvider, LlmClient, VisionAnalyzer } from '@elbratec/ai';
import type { MetaCloudProvider } from '@elbratec/messaging';
import type { Antivirus } from '../seguranca/clamav';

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
    antivirus?: Antivirus | null;
    avVersion?: string | null;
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
    // Antivírus: "ativa" só quando o clamd responde; configurado sem resposta = erro visível
    await sql`select jobs_api.integration_report(${id}, 'antivirus',
      ${deps.antivirus ? (deps.avVersion ? 'ativa' : 'erro') : 'nao_configurada'},
      ${sql.json({ engine: deps.antivirus?.engine ?? null, versao: deps.avVersion ?? null })},
      ${deps.antivirus && !deps.avVersion ? 'clamd não respondeu' : null})`;
    // Transcrição de áudio e quadros de vídeo: provedor ainda não decidido (D-03)
    await sql`select jobs_api.integration_report(${id}, 'ai_transcription', 'nao_configurada', ${sql.json({ motivo: 'provedor não definido (D-03)' })})`;
    await sql`select jobs_api.integration_report(${id}, 'whatsapp', ${deps.whatsapp ? 'configurada' : 'nao_configurada'}, ${sql.json({})})`;
  }
}
