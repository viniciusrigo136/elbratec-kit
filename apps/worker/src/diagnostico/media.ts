import { z } from 'zod';
import type { Sql } from 'postgres';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  extractedFields,
  isRetryableLlmError,
  type VisionAnalyzer,
  type VisionInput,
} from '@elbratec/ai';
import type { Logger } from '../logger';

export const MediaPayload = z.object({ attachment_id: z.string().uuid() });

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
/** Limite da imagem enviada ao provedor de visão (fotos maiores pedem reenvio menor ou análise humana). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

interface AnalysisInfo {
  id: string;
  bucket: string;
  path: string;
  mime: string;
  tamanho: number;
  tipo_pedido: string | null;
  cadastro: Record<string, unknown> | null;
  analisado: boolean;
  modelo: {
    provider: string;
    model: string;
    params: { effort?: string; max_tokens?: number; fallbacks?: string | null };
  } | null;
}

/** Decide o que fazer com um anexo antes de chamar qualquer provedor (testável sem rede). */
export function analysisPlan(
  info: Pick<AnalysisInfo, 'mime' | 'tamanho'>,
  vision: VisionAnalyzer | null,
):
  | { kind: 'analisar' }
  | { kind: 'status'; status: 'nao_configurado' | 'nao_suportado'; motivo: string } {
  if (info.mime.startsWith('audio/') || info.mime.startsWith('video/'))
    return {
      kind: 'status',
      status: 'nao_configurado',
      motivo: 'transcrição de áudio e análise de vídeo sem provedor definido (D-03)',
    };
  if (!IMAGE_TYPES.has(info.mime))
    return {
      kind: 'status',
      status: 'nao_suportado',
      motivo: `análise automática indisponível para ${info.mime}: avaliação humana`,
    };
  if (info.tamanho > MAX_IMAGE_BYTES)
    return {
      kind: 'status',
      status: 'nao_suportado',
      motivo: 'imagem acima de 5 MB: avaliação humana',
    };
  if (!vision)
    return {
      kind: 'status',
      status: 'nao_configurado',
      motivo: 'análise de imagens não configurada',
    };
  return { kind: 'analisar' };
}

/** Um anexo da fila media_process → análise estruturada gravada pelo banco (efeitos: pendência, restrito, risco). */
export async function analyzeAttachment(
  deps: { sql: Sql; storage: SupabaseClient; vision: VisionAnalyzer | null; logger: Logger },
  payload: unknown,
) {
  const { sql, storage, vision, logger } = deps;
  const { attachment_id } = MediaPayload.parse(payload);
  const [row] = await sql<
    { r: AnalysisInfo | null }[]
  >`select ai_api.attachment_for_analysis(${attachment_id}) as r`;
  const info = row?.r;
  if (!info || info.analisado) return;

  const plan = analysisPlan(info, vision);
  if (plan.kind === 'status') {
    await sql`select ai_api.attachment_analysis_status(${attachment_id}, ${plan.status}, ${plan.motivo})`;
    return;
  }
  const m = info.modelo;
  if (!m || m.provider !== vision!.provider) {
    await sql`select ai_api.attachment_analysis_status(${attachment_id}, 'nao_configurado', 'modelo de visão não configurado')`;
    return;
  }
  const { data, error } = await storage.storage.from(info.bucket).download(info.path);
  if (error || !data) throw new Error(`download falhou: ${error?.message ?? 'sem dados'}`);
  const bytes = Buffer.from(await data.arrayBuffer());
  try {
    const res = await vision!.analyze(
      {
        image: {
          data: bytes.toString('base64'),
          mediaType: info.mime as VisionInput['image']['mediaType'],
        },
        tipoPedido: info.tipo_pedido,
        cadastro: info.cadastro,
      },
      {
        model: m.model,
        maxTokens: m.params.max_tokens ?? 4000,
        effort: (m.params.effort ?? 'medium') as 'medium',
        fallbacks:
          m.params.fallbacks === undefined || m.params.fallbacks === 'default' ? 'default' : null,
      },
    );
    const review = { ...res.review, campos_extraidos: extractedFields(res.review) };
    await sql`select ai_api.save_evidence_review(${attachment_id}, ${sql.json(review as never)}, ${res.model})`;
    logger.info('evidência analisada', { attachment_id, legibilidade: res.review.legibilidade });
  } catch (e) {
    if (isRetryableLlmError(e)) throw e; // volta para a fila
    await sql`select ai_api.attachment_analysis_status(${attachment_id}, 'erro', ${String((e as Error).message).slice(0, 300)})`;
  }
}
