import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Sql } from 'postgres';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logger } from '../logger';
import type { Antivirus } from './clamav';
import { compatible, pdfActiveContent, sniffMime } from './filetype';

export const ScanPayload = z.object({ attachment_id: z.string().uuid() });

interface Target {
  id: string;
  organization_id: string;
  bucket: string;
  path: string;
  mime: string;
  tamanho: number;
  status: string;
  upload: string;
  politica: Record<string, { mimes: string[]; max: number; ativo: boolean }>;
}

/** Verificações sem antivírus (formato real, política, PDF ativo). Puro: testável sem rede. */
export function staticChecks(bytes: Uint8Array, t: Pick<Target, 'mime' | 'politica'>) {
  const real = sniffMime(bytes);
  const problems: string[] = [];
  const policy = Object.values(t.politica ?? {}).find((p) => p.ativo && p.mimes.includes(t.mime));
  if (!policy) problems.push(`formato ${t.mime} não permitido`);
  else if (bytes.byteLength > policy.max) problems.push('arquivo maior que o permitido');
  if (!compatible(t.mime, real))
    problems.push(
      `conteúdo real (${real ?? 'desconhecido'}) não corresponde ao tipo informado (${t.mime})`,
    );
  if (real === 'application/pdf') problems.push(...pdfActiveContent(bytes));
  return { real, problems };
}

/**
 * Um arquivo da fila file_scan: baixa da quarentena (chave de servidor), confere e, se limpo, copia para `evidence`
 * antes de o banco apontar o registro para lá. Sem antivírus configurado, o arquivo fica retido com o motivo.
 */
export async function scanAttachment(
  deps: { sql: Sql; storage: SupabaseClient; antivirus: Antivirus | null; logger: Logger },
  payload: unknown,
) {
  const { sql, storage, antivirus, logger } = deps;
  const { attachment_id } = ScanPayload.parse(payload);
  const [row] = await sql<
    { r: Target | null }[]
  >`select jobs_api.scan_target(${attachment_id}) as r`;
  const t = row?.r;
  if (!t || t.bucket !== 'quarantine' || t.upload !== 'enviado') return; // já resolvido ou upload incompleto
  if (!antivirus) {
    await sql`select jobs_api.scan_pending(${attachment_id}, 'Retido: antivírus não configurado no servidor')`;
    return;
  }
  const started = Date.now();
  const { data, error } = await storage.storage.from('quarantine').download(t.path);
  if (error || !data)
    throw new Error(`download da quarentena falhou: ${error?.message ?? 'sem dados'}`);
  const bytes = new Uint8Array(await data.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const { real, problems } = staticChecks(bytes, t);
  const av = await antivirus.scan(bytes); // erro de conexão sobe: a fila tenta de novo
  const version = await antivirus.version().catch(() => null);
  const checks = { formato_real: real, problemas: problems, tamanho: bytes.byteLength };
  const duration = Date.now() - started;

  if (av.infected || problems.length) {
    const verdict = av.infected ? 'infectado' : 'suspeito';
    await sql`select jobs_api.scan_result(${attachment_id}, ${verdict}, ${antivirus.engine}, ${version}, ${[...av.threats, ...problems]},
                                          ${real}, ${sha256}, ${sql.json(checks)}, ${duration})`;
    logger.warn('arquivo bloqueado', {
      attachment_id,
      verdict,
      ameacas: av.threats.length + problems.length,
    });
    return;
  }
  // Limpo: copia para o bucket liberado e remove da quarentena
  const up = await storage.storage
    .from('evidence')
    .upload(t.path, bytes, { contentType: t.mime, upsert: true });
  if (up.error) throw new Error(`cópia para evidências falhou: ${up.error.message}`);
  await sql`select jobs_api.scan_result(${attachment_id}, 'limpo', ${antivirus.engine}, ${version}, ${[]}, ${real}, ${sha256},
                                        ${sql.json(checks)}, ${duration}, ${t.path})`;
  await storage.storage.from('quarantine').remove([t.path]);
  logger.info('arquivo liberado pelo antivírus', { attachment_id });
}
