import { expect, test } from '@playwright/test';

test('sem sessão, áreas internas levam ao login', async ({ page }) => {
  await page.goto('/protocolos');
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole('heading', { name: 'Entrar na central' })).toBeVisible();
});

test('login avisa quando o Supabase não está configurado', async ({ page }) => {
  test.skip(process.env.E2E_SUPABASE === '1', 'build com Supabase configurado');
  await page.goto('/entrar');
  await expect(page.getByText('Supabase não configurado neste ambiente.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeDisabled();
});

test('central de atendimento: assumir conversa bloqueia a IA e libera o campo', async ({
  page,
  isMobile,
}) => {
  await page.goto('/design/atendimentos');
  if (isMobile) await page.getByRole('tab', { name: 'Chat' }).click();
  const thread = page.getByRole('region', { name: 'Conversa com Marina Duarte' }).last();
  const textarea = thread.getByRole('textbox', { name: 'Mensagem' });
  await expect(textarea).toBeDisabled();
  await thread.getByRole('button', { name: 'Assumir conversa' }).click();
  await expect(
    thread.getByRole('status').filter({ hasText: 'A IA não envia mensagens' }),
  ).toBeVisible();
  await expect(textarea).toBeEnabled();
  await expect(thread.getByRole('button', { name: 'Devolver à IA' })).toBeVisible();
});

test('celular: áreas da central em abas', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'somente celular');
  await page.goto('/design/atendimentos');
  await page.getByRole('tab', { name: 'Contexto' }).click();
  await expect(page.getByRole('heading', { name: 'Linha do tempo' })).toBeVisible();
  await page.getByRole('tab', { name: 'Conversas' }).click();
  await expect(page.getByRole('radio', { name: 'Críticas' })).toBeVisible();
});

test('busca global abre com Ctrl+K e reconhece protocolo', async ({ page, isMobile }) => {
  test.skip(isMobile, 'atalho de teclado');
  await page.goto('/design');
  await expect(page.getByRole('heading', { name: /Design system/ })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Protocolo, série, telefone ou módulo').fill('ELB-20261129-000011');
  await expect(
    page.getByRole('option', { name: /Abrir protocolo ELB-20261129-000011/ }),
  ).toBeVisible();
});

test('tema escuro respeita a preferência do sistema', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/entrar');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await ctx.close();
});
