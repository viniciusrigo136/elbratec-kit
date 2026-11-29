import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

// Requer Supabase local com seed, build com .env.local e o worker rodando (pnpm worker:dev).
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/dashboard$/);
}

// PDF SINTÉTICO (não é manual real): marcador único evita colisão com a deduplicação por hash
const marker = `E2E${Date.now()}`;
async function syntheticPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of [
    ['DOCUMENTO SINTETICO E2E', 'Carregador DC 20/30/40 kW', marker],
    ['5 CODIGOS DE ERRO', `Codigo ${marker}-X9: falha de teste automatizado.`],
  ]) {
    const p = doc.addPage([595, 842]);
    lines.forEach((l, i) => p.drawText(l, { x: 40, y: 800 - i * 18, size: 12, font }));
  }
  return Buffer.from(await doc.save());
}

test('curadoria: enviar, processar, resolver divergência e aprovar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'curadoria no computador');
  test.setTimeout(90_000);
  await login(page, 'tecnica@demo.elbratec.local');
  await page.goto('/documentos');
  await page.getByRole('button', { name: 'Enviar documento' }).click();
  await page.setInputFiles('input[type=file]', {
    name: 'e2e_7-40kW.pdf',
    mimeType: 'application/pdf',
    buffer: await syntheticPdf(),
  });
  await page.getByRole('textbox', { name: /^Título/ }).fill(`Documento ${marker}`);
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await page.waitForURL(/\/documentos\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Indexado', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/O nome do arquivo indica 7, 40 kW/)).toBeVisible();

  await page.getByRole('button', { name: 'Marcar como resolvida' }).click();
  await page.getByLabel(/Como foi resolvida/).fill('Teste automatizado: divergência intencional.');
  await page.getByRole('button', { name: 'Marcar como resolvida' }).last().click();
  await page.getByRole('button', { name: 'Revisar versão' }).click();
  await page.getByRole('button', { name: 'Registrar decisão' }).click();
  await expect(page.getByText('Aprovado', { exact: true })).toBeVisible();
});

test('assistente devolve o trecho aprovado com documento e página', async ({ page, isMobile }) => {
  test.skip(isMobile, 'depende do documento aprovado no teste anterior (mesmo projeto)');
  await login(page, 'atendente@demo.elbratec.local');
  await page.goto('/assistente-tecnico');
  await page.getByPlaceholder(/E-07/).fill(`${marker}-X9`);
  await page.getByRole('button', { name: 'Consultar' }).click();
  const result = page
    .getByRole('list', { name: 'Fontes encontradas' })
    .getByRole('listitem')
    .first();
  await expect(result).toContainText(`Documento ${marker}`);
  await expect(result).toContainText('p. 2');
  await expect(page.getByText('Não configurada')).toBeVisible();
});
