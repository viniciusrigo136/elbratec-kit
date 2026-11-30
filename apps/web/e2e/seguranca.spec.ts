import { expect, test } from '@playwright/test';
import { enterTotp, login } from './auth';

// Requer Supabase local com seed (autenticador de demonstração) e o worker com clamd (scripts/clamav-teste.sh).
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase e worker rodando');

test('admin sem o código do autenticador não acessa nada; com o código, entra', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill('admin@demo.elbratec.local');
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Confirme com o autenticador' })).toBeVisible();
  await page.getByLabel('Código de 6 dígitos').fill('000000');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText(/Código inválido/)).toBeVisible();
  await enterTotp(page);
  await expect(page.locator('main#conteudo')).toBeVisible();
  await page.goto('/conta/seguranca');
  await expect(page.getByText('verificada em duas etapas')).toBeVisible();
});

test('painel de segurança: política, membros, arquivos e eventos', async ({ page, isMobile }) => {
  test.skip(isMobile, 'administração no computador');
  await login(page, 'admin@demo.elbratec.local');
  await page.goto('/usuarios/seguranca');
  await expect(page.getByRole('heading', { name: 'Segurança', exact: true })).toBeVisible();
  await expect(page.getByLabel('Gestor')).toBeDisabled(); // obrigatório
  await expect(
    page
      .getByText('Pendente (obrigatório)')
      .or(page.getByText(/Ativo \(\d\)/))
      .first(),
  ).toBeVisible();
  await expect(page.getByText(/Antivírus:/)).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Código do autenticador confirmado' }).first(),
  ).toBeVisible({ timeout: 15_000 });
});

test('atendente (MFA configurável) entra só com senha', async ({ page }) => {
  await login(page, 'atendente@demo.elbratec.local');
  await expect(page.getByRole('heading', { name: 'Confirme com o autenticador' })).toHaveCount(0);
});
