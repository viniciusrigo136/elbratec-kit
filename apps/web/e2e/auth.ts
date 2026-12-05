import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';

/** TOTP (RFC 6238) do autenticador de DEMONSTRAÇÃO do seed local. Só para testes. */
export const DEMO_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
export function totp(secret = DEMO_TOTP_SECRET, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, '0');
}

/**
 * Entra como a pessoa. Papéis com MFA obrigatório reaproveitam a sessão aal2 criada no global-setup;
 * os demais entram pela tela de login com senha.
 */
export async function login(page: Page, email: string, expectInternal = true) {
  const file = resolve(import.meta.dirname, '.auth', `${email}.json`);
  if (expectInternal && existsSync(file)) {
    const { storageKey, session } = JSON.parse(readFileSync(file, 'utf8')) as {
      storageKey: string;
      session: unknown;
    };
    await page.goto('/entrar');
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k!, v!),
      [storageKey, JSON.stringify(session)],
    );
    await page.goto('/dashboard');
    await expect(page.locator('main#conteudo')).toBeVisible();
    return;
  }
  await loginWithPassword(page, email, expectInternal);
}

/** Login completo pela tela (senha e, se pedido, o código do autenticador). */
export async function loginWithPassword(page: Page, email: string, expectInternal = true) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('Elbratec@demo1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  if (!expectInternal) return;
  await page.waitForURL(/\/dashboard$/);
  const mfa = page.getByRole('heading', { name: 'Confirme com o autenticador' });
  const shell = page.locator('main#conteudo');
  await expect(mfa.or(shell)).toBeVisible();
  if (await mfa.isVisible()) await enterTotp(page);
  await expect(shell).toBeVisible();
}

/**
 * Digita o código atual. O Supabase não aceita o mesmo código duas vezes (testes paralelos com o mesmo usuário):
 * se for recusado, espera a próxima janela de 30 s e tenta de novo.
 */
export async function enterTotp(page: Page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByLabel('Código de 6 dígitos').fill(totp());
    await page.getByRole('button', { name: 'Confirmar' }).click();
    const ok = await page
      .locator('main#conteudo')
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
  }
}
