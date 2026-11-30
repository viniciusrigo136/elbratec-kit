// Teste de ponta a ponta da ingestão (Supabase local + seed + `pnpm env:local`):
// upload real de um PDF SINTÉTICO pela API como responsável técnica → fila → worker → trechos → busca.
// Uso: node apps/worker/scripts/ingestao-ponta-a-ponta.mjs   (rodar da raiz do monorepo)
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { verifyDemoMfa } from '../../../scripts/totp.mjs';

process.loadEnvFile('.env.local');
const ORG = '00000000-0000-4000-8000-000000000001';
const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});
const { error: loginErr } = await sb.auth.signInWithPassword({
  email: 'tecnica@demo.elbratec.local',
  password: 'Elbratec@demo1',
});
if (loginErr) throw loginErr;
// Responsável técnico: papel com MFA obrigatório (autenticador de demonstração do seed local)
await verifyDemoMfa(sb);

// PDF sintético, com marcador único para não colidir com execuções anteriores (deduplicação por hash)
const marker = `TESTE${Date.now()}`;
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const pages = [
  ['DOCUMENTO SINTETICO DE TESTE', 'Carregador DC 20/30/40 kW', marker],
  [],
  [
    '5 CODIGOS DE ERRO',
    'Codigo E-07: falha de comunicacao com a plataforma.',
    'Verifique o DNS e o gateway da rede.',
  ],
];
for (const lines of pages) {
  const p = doc.addPage([595, 842]);
  lines.forEach((l, i) => p.drawText(l, { x: 40, y: 800 - i * 16, size: 11, font }));
}
const bytes = await doc.save();
const sha = createHash('sha256').update(bytes).digest('hex');

const { data: reg, error: regErr } = await sb.rpc('document_register', {
  p_org: ORG,
  p_file_name: 'manual_sintetico_7-40kW.pdf',
  p_mime_type: 'application/pdf',
  p_size_bytes: bytes.length,
  p_sha256: sha,
  p_title: `Documento sintético ${marker}`,
  p_doc_type: 'manual_instalacao',
  p_audience: 'tecnico',
  p_family: 'dc',
});
if (regErr) throw regErr;
const v = reg[0];
const up = await sb.storage
  .from('documents')
  .upload(v.storage_path, bytes, { contentType: 'application/pdf' });
if (up.error) throw up.error;
const conf = await sb.rpc('document_version_confirm', { p_version: v.version_id, p_ok: true });
if (conf.error) throw conf.error;

execSync('pnpm --filter @elbratec/worker run:once', { stdio: 'inherit' });

const { data: ver } = await sb
  .from('document_versions')
  .select('processing_status, page_count, pages_without_text, embedding_status')
  .eq('id', v.version_id)
  .single();
const { count: chunks } = await sb
  .from('document_chunks')
  .select('id', { count: 'exact', head: true })
  .eq('version_id', v.version_id);
const { data: disc } = await sb
  .from('document_discrepancies')
  .select('field, found_value, expected_value')
  .eq('version_id', v.version_id);
const { data: hits } = await sb.rpc('search_knowledge', {
  p_org: ORG,
  p_query: 'E-07',
  p_include_unapproved: true,
});
const hit = hits?.find((h) => h.source_id === v.version_id);

const result = {
  versao: ver,
  trechos: chunks,
  divergencias: disc,
  busca: hit
    ? { titulo: hit.title, paginas: [hit.page_from, hit.page_to], aprovado: hit.approved }
    : null,
};
console.log(JSON.stringify(result, null, 1));
const ok =
  ver?.processing_status === 'indexado' &&
  ver.page_count === 3 &&
  ver.pages_without_text === 1 &&
  chunks > 0 &&
  disc?.some((d) => d.found_value === '7, 40 kW' && d.expected_value === '20, 30, 40 kW') &&
  hit &&
  hit.page_from === 3 &&
  hit.approved === false;
if (!ok) {
  console.error('FALHOU');
  process.exit(1);
}
console.log('Ingestão de ponta a ponta: OK');
