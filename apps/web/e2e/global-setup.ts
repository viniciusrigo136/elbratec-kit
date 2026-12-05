import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { totp } from './auth';

/**
 * Sessões já verificadas em duas etapas (aal2) para os papéis com MFA obrigatório, criadas UMA vez por execução.
 * O Supabase não aceita o mesmo código TOTP duas vezes para o mesmo usuário; com testes em paralelo, cada login
 * repetido colidiria. Usuários diferentes podem usar o mesmo código na mesma janela.
 */
export const MFA_USERS = [
  'admin@demo.elbratec.local',
  'gestor@demo.elbratec.local',
  'tecnica@demo.elbratec.local',
];
export const SESSION_DIR = resolve(import.meta.dirname, '.auth');

export default async function globalSetup() {
  if (process.env.E2E_SUPABASE !== '1') return;
  process.loadEnvFile(resolve(import.meta.dirname, '../../../.env.local'));
  const url = process.env.VITE_SUPABASE_URL!;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
  mkdirSync(SESSION_DIR, { recursive: true });
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
  await Promise.all(
    MFA_USERS.map(async (email) => {
      const s = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await s.auth.signInWithPassword({ email, password: 'Elbratec@demo1' });
      if (error) throw error;
      const { data: f } = await s.auth.mfa.listFactors();
      // Código já usado por outro processo nesta janela de 30 s: espera a próxima
      for (let i = 0; ; i++) {
        const v = await s.auth.mfa.challengeAndVerify({ factorId: f!.totp[0]!.id, code: totp() });
        if (!v.error) break;
        if (i === 2) throw v.error;
        await new Promise((r) => setTimeout(r, 30_000 - (Date.now() % 30_000) + 500));
      }
      const { data } = await s.auth.getSession();
      writeFileSync(
        resolve(SESSION_DIR, `${email}.json`),
        JSON.stringify({ storageKey, session: data.session }),
      );
    }),
  );
}
