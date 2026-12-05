import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// Convite e recuperação de senha contra o Supabase LOCAL. A chave secreta local só é usada aqui, no Node
// do teste (para gerar o link que normalmente chega por e-mail), nunca no navegador.
test.skip(process.env.E2E_SUPABASE !== '1', 'defina E2E_SUPABASE=1 com Supabase rodando');
const envFile = resolve(import.meta.dirname, '../../../.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const API = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SECRET = process.env.SUPABASE_SECRET_KEY ?? '';

/** Gera o link (convite/recuperação) e devolve o destino final com o fragmento de sessão, no endereço do teste. */
async function linkFor(type: 'invite' | 'recovery', email: string, base: string) {
  const r = await fetch(`${API}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: SECRET,
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ type, email, redirect_to: `${base}/entrar` }),
  });
  const body = (await r.json()) as { action_link?: string; msg?: string };
  if (!body.action_link) throw new Error(`generate_link falhou: ${JSON.stringify(body)}`);
  const v = await fetch(body.action_link, { redirect: 'manual' });
  const loc = new URL(v.headers.get('location') ?? '');
  return `${base}/entrar${loc.hash}`;
}

async function setPassword(page: Page, pwd: string) {
  await expect(page.getByRole('heading', { name: 'Defina sua senha' })).toBeVisible();
  await page.getByLabel('Nova senha').fill('curta1A');
  await page.getByLabel('Repita a senha').fill('curta1A');
  await page.getByRole('button', { name: 'Salvar senha' }).click();
  await expect(page.getByRole('alert')).toContainText('pelo menos 10 caracteres');
  await page.getByLabel('Nova senha').fill(pwd);
  await page.getByLabel('Repita a senha').fill(pwd);
  await page.getByRole('button', { name: 'Salvar senha' }).click();
}

test('convite: a pessoa define a senha no primeiro acesso e depois entra com ela', async ({
  page,
  baseURL,
}) => {
  const email = `convite.${Date.now()}@exemplo.test`;
  const pwd = 'NovaSenha2026x';
  await page.goto(await linkFor('invite', email, baseURL!));
  await setPassword(page, pwd);
  // Sem vínculo com organização ainda: o sistema diz isso (o administrador libera depois)
  await expect(
    page.getByRole('heading', { name: 'Seu acesso ainda não foi liberado' }),
  ).toBeVisible();

  // A senha definida vale para um novo login
  const ctx = await page.context().browser()!.newContext({ baseURL });
  const p2 = await ctx.newPage();
  await p2.goto('/entrar');
  await p2.getByLabel('E-mail').fill(email);
  await p2.getByLabel('Senha').fill(pwd);
  await p2.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(
    p2.getByRole('heading', { name: 'Seu acesso ainda não foi liberado' }),
  ).toBeVisible();
  await ctx.close();
});

test('esqueci minha senha: pedido sem revelar se a conta existe, e o link permite trocar a senha', async ({
  page,
  baseURL,
}) => {
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
  await page.getByLabel('E-mail').fill('ninguem@exemplo.test');
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('status')).toContainText('Se o e-mail estiver cadastrado');

  // Conta nova (para não alterar as contas de demonstração usadas pelos outros testes).
  // O link do e-mail abre com carregamento completo (aba nova): sai da página antes, senão só muda o fragmento.
  const email = `recupera.${Date.now()}@exemplo.test`;
  await page.goto('about:blank');
  await page.goto(await linkFor('invite', email, baseURL!));
  await setPassword(page, 'PrimeiraSenha2026');
  await expect(
    page.getByRole('heading', { name: 'Seu acesso ainda não foi liberado' }),
  ).toBeVisible();
  const ctx = await page.context().browser()!.newContext({ baseURL });
  const p2 = await ctx.newPage();
  await p2.goto(await linkFor('recovery', email, baseURL!));
  await setPassword(p2, 'SegundaSenha2026');
  await expect(
    p2.getByRole('heading', { name: 'Seu acesso ainda não foi liberado' }),
  ).toBeVisible();
  await ctx.close();
});
