import { expect, test, type Page } from '@playwright/test';

// Requer Supabase local com seed (pnpm exec supabase db reset) e build com .env.local configurado.
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com o Supabase local rodando');
test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, expectInternal = true) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  if (expectInternal) await page.waitForURL(/\/dashboard$/);
}

test('administradora entra e vê o painel com dados reais', async ({ page }) => {
  await login(page, 'admin@demo.elbratec.local');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Protocolos abertos')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Críticos em aberto' })).toBeVisible();
});

test('fluxo manual: abrir protocolo, mudar status e anotar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'fluxo de equipe interna no computador');
  await login(page, 'admin@demo.elbratec.local');
  await page.goto('/protocolos/novo');
  const titulo = `E2E ${Date.now()}`;
  await page.getByRole('textbox', { name: /^Assunto/ }).fill(titulo);
  await page.getByRole('combobox', { name: /^Setor/ }).selectOption({ label: 'EcoCharge' });
  await page.getByRole('button', { name: 'Abrir protocolo' }).click();
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
  await expect(page.locator('[aria-label^="Protocolo ELB-"]').first()).toBeVisible();

  await page.getByRole('button', { name: 'Mudar status' }).click();
  await page.getByLabel('Novo status').selectOption({ label: 'Aguardando evidências' });
  await page.getByRole('button', { name: 'Mudar status' }).last().click();
  await expect(page.getByText('Aguardando evidências').first()).toBeVisible();

  await page.getByLabel('Anotação interna').fill('Pedir foto da etiqueta.');
  await page.getByRole('button', { name: 'Adicionar anotação' }).click();
  await expect(page.getByText('Pedir foto da etiqueta.')).toBeVisible();
});

test('atendente só vê protocolos dos seus setores', async ({ page }) => {
  await login(page, 'atendente@demo.elbratec.local');
  await page.goto('/protocolos');
  await expect(
    page.getByText('Inversor aparece offline no aplicativo').filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('Dúvida sobre BESS para demanda contratada')).toHaveCount(0);
});

test('cliente do portal não entra na área interna', async ({ page }) => {
  await login(page, 'cliente.b@demo.elbratec.local', false);
  await expect(
    page.getByRole('heading', { name: 'Seu acesso ainda não foi liberado' }),
  ).toBeVisible();
});
