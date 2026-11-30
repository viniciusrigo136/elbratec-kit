/**
 * Integração: quarentena real no Storage local + clamd real (assinatura de teste EICAR: bash scripts/clamav-teste.sh).
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { createLogger } from '../logger';
import { ClamdClient } from './clamav';
import { scanAttachment } from './scan';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled =
  process.env.INTEGRATION === '1' &&
  Boolean(process.env.DATABASE_URL_JOB_WORKER && process.env.CLAMAV_HOST);
const ORG = '00000000-0000-4000-8000-000000000001';
const logger = createLogger('error');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
// Arquivo de TESTE padrão da indústria (EICAR): inofensivo, todo antivírus detecta
const EICAR = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');

describe.skipIf(!enabled)('antivírus e quarentena (clamd real)', () => {
  const job = postgres(process.env.DATABASE_URL_JOB_WORKER ?? '', { prepare: false, max: 2 });
  const admin = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
    prepare: false,
    max: 1,
  });
  const storage = createClient(
    process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
    process.env.SUPABASE_SECRET_KEY ?? 'x',
    {
      auth: { persistSession: false },
    },
  );
  const antivirus = new ClamdClient(
    process.env.CLAMAV_HOST ?? '127.0.0.1',
    Number(process.env.CLAMAV_PORT ?? 3310),
  );
  afterAll(async () => Promise.all([job.end(), admin.end()]));

  async function quarantined(name: string, mime: string, bytes: Buffer) {
    await admin`select set_config('request.jwt.claims', ${JSON.stringify({ sub: '10000000-0000-4000-8000-000000000001', role: 'authenticated', aal: 'aal2' })}, false)`;
    const [t] =
      await admin`select id from public.tickets where protocol_number like 'ELB-%-000001'`;
    const [a] =
      await admin`select * from public.attachment_register(${t!.id}, ${name}, ${mime}, ${bytes.byteLength}, 'cliente')`;
    const up = await storage.storage
      .from('quarantine')
      .upload(a!.storage_path, bytes, { contentType: mime });
    if (up.error) throw up.error;
    await admin`update public.attachments set upload_status = 'enviado' where id = ${a!.attachment_id}`;
    return a as unknown as { attachment_id: string; storage_path: string };
  }

  it('arquivo limpo sai da quarentena e segue para análise', async () => {
    const a = await quarantined('etiqueta.png', 'image/png', PNG);
    await scanAttachment(
      { sql: job, storage, antivirus, logger },
      { attachment_id: a.attachment_id },
    );
    const [row] =
      await admin`select bucket, scan_status, analysis_status from public.attachments where id = ${a.attachment_id}`;
    expect(row).toMatchObject({
      bucket: 'evidence',
      scan_status: 'limpo',
      analysis_status: 'na_fila',
    });
    expect((await storage.storage.from('evidence').download(a.storage_path)).data).toBeTruthy();
    expect((await storage.storage.from('quarantine').download(a.storage_path)).data).toBeNull();
  });

  it('EICAR é bloqueado, fica na quarentena e o administrador é avisado', async () => {
    const a = await quarantined('nota.txt', 'text/plain', EICAR);
    await scanAttachment(
      { sql: job, storage, antivirus, logger },
      { attachment_id: a.attachment_id },
    );
    const [row] =
      await admin`select bucket, scan_status from public.attachments where id = ${a.attachment_id}`;
    expect(row).toMatchObject({ bucket: 'quarantine', scan_status: 'infectado' });
    const [scan] =
      await admin`select engine, threats from public.file_scans where attachment_id = ${a.attachment_id}`;
    expect(scan?.engine).toBe('clamav');
    expect(String(scan?.threats)).toMatch(/Eicar/i);
    const [n] =
      await admin`select count(*)::int as n from public.notifications where type = 'ameaca' and body like ${'nota.txt%'}`;
    expect(n?.n).toBeGreaterThan(0);
  });

  it('imagem que na verdade é executável fica como suspeita', async () => {
    const a = await quarantined(
      'foto.jpg',
      'image/jpeg',
      Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00'),
    );
    await scanAttachment(
      { sql: job, storage, antivirus, logger },
      { attachment_id: a.attachment_id },
    );
    const [row] =
      await admin`select scan_status from public.attachments where id = ${a.attachment_id}`;
    expect(row?.scan_status).toBe('suspeito');
  });

  it('sem antivírus configurado o arquivo fica retido com o motivo', async () => {
    const a = await quarantined('foto2.png', 'image/png', PNG);
    await scanAttachment(
      { sql: job, storage, antivirus: null, logger },
      { attachment_id: a.attachment_id },
    );
    const [row] =
      await admin`select bucket, scan_status, analysis_error from public.attachments where id = ${a.attachment_id}`;
    expect(row).toMatchObject({ bucket: 'quarantine', scan_status: 'quarentena' });
    expect(row?.analysis_error).toMatch(/antivírus não configurado/);
  });
});
