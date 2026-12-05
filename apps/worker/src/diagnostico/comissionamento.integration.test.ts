/**
 * Integração: comissionamento concluído pelas RPCs reais → PDF (Chromium real) no bucket privado → hash gravado confere com o arquivo.
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test   (precisa de `pnpm env:local`)
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { createLogger } from '../logger';
import { chromiumRenderer, generateReport, renderComissionamentoHtml } from './report';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled =
  process.env.INTEGRATION === '1' &&
  Boolean(process.env.DATABASE_URL_JOB_WORKER && process.env.SUPABASE_SECRET_KEY);
const logger = createLogger('error');
const TECNICO = '10000000-0000-4000-8000-000000000004';

describe('HTML do comissionamento', () => {
  it('escapa o conteúdo e destaca pendências', () => {
    const html = renderComissionamentoHtml(
      {
        resultado: 'com_pendencias',
        equipamento: { serie: '<script>x</script>', modelo: 'DC', familia: 'dc' },
        itens: [{ titulo: 'Etiqueta', resultado: 'pendente', evidencias: 0 }],
        tecnico: { nome: 'Tiago', qualificacoes: { NR10: '2027-01-01' } },
      },
      1,
    );
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('COM PENDÊNCIAS (1)');
    expect(html).toContain('NR10 (válida até 2027-01-01)');
  });
});

describe.skipIf(!enabled)('comissionamento no banco real', () => {
  const job = postgres(process.env.DATABASE_URL_JOB_WORKER ?? '', { prepare: false, max: 2 });
  const admin = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
    prepare: false,
    max: 1,
  });
  const storage = createClient(
    process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
    process.env.SUPABASE_SECRET_KEY ?? 'nao-usado',
    { auth: { persistSession: false } },
  );
  afterAll(async () => Promise.all([job.end(), admin.end()]));

  it('PDF gerado com hash que confere com o arquivo guardado', async () => {
    const render = await chromiumRenderer(process.env.CHROMIUM_PATH);
    expect(render, 'Chromium indisponível para o teste').not.toBeNull();
    const reportId = await admin.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: TECNICO, role: 'authenticated', aal: 'aal2' })}, true)`;
      await tx`set local role authenticated`;
      const [e] = await tx<{ id: string }[]>`
        select e.id from public.equipment e where e.serial_number = 'DEMO-SPL-0000005'`;
      const [t] = await tx<
        { id: string }[]
      >`select id from public.technicians where profile_id = ${TECNICO}`;
      const [c] = await tx<{ id: string }[]>`
        select public.commissioning_start(${e!.id}, ${t!.id}, '{"endereco":"Pátio de testes"}') as id`;
      await tx`select public.commissioning_record_item(${c!.id}, 'torque', 'nao_aplicavel', null, null, '{}', 'Sem torque especificado')`;
      const [r] = await tx<{ id: string }[]>`
        select public.commissioning_complete(${c!.id}, '1.0.0', 'CP-SPL-5', current_date) as id`;
      return r!.id;
    });
    await generateReport({ sql: job, storage, render, logger }, { report_id: reportId });
    const [rep] =
      await admin`select status, storage_path, sha256 from public.reports where id = ${reportId}`;
    expect(rep!.status).toBe('gerado');
    const dl = await storage.storage.from('reports').download(rep!.storage_path);
    expect(dl.error).toBeNull();
    const bytes = Buffer.from(await dl.data!.arrayBuffer());
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(rep!.sha256);
  });
});
