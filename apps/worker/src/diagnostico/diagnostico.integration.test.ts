/**
 * Integração contra o BANCO e o STORAGE locais: análise de imagem (visão roteirizada de teste) e PDF de triagem (Chromium real).
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test   (precisa de `pnpm env:local`)
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { MockScriptedVision } from '../../../../packages/ai/src/__mocks__/scripted-vision';
import { createLogger } from '../logger';
import { analyzeAttachment } from './media';
import { chromiumRenderer, generateReport } from './report';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled =
  process.env.INTEGRATION === '1' &&
  Boolean(process.env.DATABASE_URL_AI_WORKER && process.env.SUPABASE_SECRET_KEY);
const ORG = '00000000-0000-4000-8000-000000000001';
const logger = createLogger('error');
// 1×1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe.skipIf(!enabled)('diagnóstico no banco real', () => {
  const ai = postgres(process.env.DATABASE_URL_AI_WORKER ?? '', { prepare: false, max: 2 });
  const job = postgres(process.env.DATABASE_URL_JOB_WORKER ?? '', { prepare: false, max: 2 });
  const admin = postgres(
    process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  const storage = createClient(
    process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', // só usado com INTEGRATION=1
    process.env.SUPABASE_SECRET_KEY ?? 'nao-usado',
    { auth: { persistSession: false } },
  );
  afterAll(async () => Promise.all([ai.end(), job.end(), admin.end()]));

  async function ticketWithImage() {
    // Abre o protocolo como a administradora de demonstração (o banco confere a permissão)
    await admin`select set_config('request.jwt.claims', ${JSON.stringify({ sub: '10000000-0000-4000-8000-000000000001', role: 'authenticated', aal: 'aal2' })}, false)`;
    const [t] =
      await admin`select (public.ticket_open(${ORG}, 'ecocharge', 'SUP', 'Integração diagnóstico')).ticket_id as id`;
    const [a] = await admin`
      insert into public.attachments (organization_id, ticket_id, bucket, storage_path, file_name, mime_type, size_bytes, source, visibility, evidence_type, scan_status)
      values (${ORG}, ${t!.id}, 'evidence', ${`${ORG}/${t!.id}/${crypto.randomUUID()}.png`}, 'etiqueta.png', 'image/png', ${PNG.byteLength}, 'portal', 'cliente', 'etiqueta', 'limpo') -- já verificado pelo antivírus (simulado)
      returning id, storage_path`;
    const up = await storage.storage
      .from('evidence')
      .upload(a!.storage_path, PNG, { contentType: 'image/png' });
    if (up.error) throw up.error;
    await admin`update public.attachments set upload_status = 'enviado' where id = ${a!.id}`;
    return { ticketId: t!.id as string, attachmentId: a!.id as string };
  }

  it('etiqueta ilegível: análise sem campos, pendência de nova foto (CA-04)', async () => {
    const { ticketId, attachmentId } = await ticketWithImage();
    const vision = new MockScriptedVision(
      [
        {
          tipo_evidencia: 'etiqueta',
          legibilidade: 'ilegivel',
          campos_extraidos: {
            modelo: 'chute',
            serie: 'chute',
            firmware: null,
            potencia: null,
            codigo_erro: null,
            leds_display: null,
            status_conexao: null,
          },
          incertezas: ['reflexo'],
          riscos_visiveis: [],
          contem_credencial: false,
          compativel_com_cadastro: null,
          divergencias: [],
          confianca: 'baixa',
          pedido_complemento: 'Foto de perto sem reflexo',
        },
      ],
      'anthropic',
    );
    await analyzeAttachment({ sql: ai, storage, vision, logger }, { attachment_id: attachmentId });
    expect(vision.calls[0]!.input.image.mediaType).toBe('image/png');
    expect(vision.calls[0]!.cfg.model).toBe('claude-opus-5-5');
    const [r] =
      await admin`select legibility, extracted_fields from public.evidence_reviews where attachment_id = ${attachmentId}`;
    expect(r).toMatchObject({ legibility: 'ilegivel', extracted_fields: {} });
    const [p] =
      await admin`select reason from public.evidence_requests where ticket_id = ${ticketId} and status = 'aberta'`;
    expect(p?.reason).toBe('Foto de perto sem reflexo');
  });

  it('sem provedor de visão: estado "não configurado", nenhuma análise inventada', async () => {
    const { attachmentId } = await ticketWithImage();
    await analyzeAttachment(
      { sql: ai, storage, vision: null, logger },
      { attachment_id: attachmentId },
    );
    const [a] =
      await admin`select analysis_status from public.attachments where id = ${attachmentId}`;
    expect(a?.analysis_status).toBe('nao_configurado');
    const [{ n }] =
      (await admin`select count(*)::int as n from public.evidence_reviews where attachment_id = ${attachmentId}`) as unknown as [
        { n: number },
      ];
    expect(n).toBe(0);
  });

  it('relatório de triagem vira PDF no bucket privado', async () => {
    const { ticketId } = await ticketWithImage();
    const [r] = await admin`select public.report_request(${ticketId}) as id`;
    const render = await chromiumRenderer(process.env.CHROMIUM_PATH);
    expect(render).not.toBeNull();
    await generateReport({ sql: job, storage, render, logger }, { report_id: r!.id });
    const [rep] = await admin`select status, storage_path from public.reports where id = ${r!.id}`;
    expect(rep?.status).toBe('gerado');
    const dl = await storage.storage.from('reports').download(rep!.storage_path);
    expect(
      Buffer.from(await dl.data!.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
  });
});
