// TOTP (RFC 6238) para testes locais e E2E com o autenticador de DEMONSTRAÇÃO do seed. Não usar em produção.
import { createHmac } from 'node:crypto';

function base32(s) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}

export function totp(secret, at = Date.now(), step = 30, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const h = createHmac('sha1', base32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}

export const DEMO_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

/**
 * Conclui a verificação em duas etapas de uma sessão supabase-js com o autenticador de demonstração.
 * O Supabase recusa reutilizar o mesmo código: se outro processo acabou de usá-lo, espera a próxima janela.
 */
export async function verifyDemoMfa(client, attempts = 3) {
  const { data } = await client.auth.mfa.listFactors();
  const factor = data?.totp?.[0];
  if (!factor) return;
  for (let i = 0; i < attempts; i++) {
    const { error } = await client.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: totp(DEMO_TOTP_SECRET),
    });
    if (!error) return;
    if (i === attempts - 1) throw error;
    await new Promise((r) => setTimeout(r, 30_000 - (Date.now() % 30_000) + 500));
  }
}
