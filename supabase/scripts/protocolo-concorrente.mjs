// CA-01: aberturas simultâneas geram protocolos únicos, sem erro.
// Uso (Supabase local rodando, seed aplicado): node supabase/scripts/protocolo-concorrente.mjs [quantidade]
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { verifyDemoMfa } from '../../scripts/totp.mjs';

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
// Chave pública local: do ambiente ou do `supabase status` (nunca a chave secreta)
const key =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  JSON.parse(
    execSync('pnpm exec supabase status -o json', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  ).PUBLISHABLE_KEY;
const total = Number(process.argv[2] ?? 50);
const ORG = '00000000-0000-4000-8000-000000000001';

// Cada "cliente" é uma sessão independente, como dois atendentes ao mesmo tempo
async function session(email) {
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: 'Elbratec@demo1' });
  if (error) throw error;
  // Gestor tem MFA obrigatório: autenticador de demonstração do seed local
  if (email.startsWith('gestor')) await verifyDemoMfa(sb);
  return sb;
}
const sessions = await Promise.all(
  ['atendente@demo.elbratec.local', 'gestor@demo.elbratec.local'].map(session),
);

const results = await Promise.all(
  Array.from({ length: total }, (_, i) =>
    sessions[i % 2].rpc('ticket_open', {
      p_org: ORG,
      p_department_code: 'ecocharge',
      p_classification: 'SUP',
      p_title: `Concorrência ${i + 1}`,
    }),
  ),
);

const errors = results.filter((r) => r.error).map((r) => r.error.message);
const numbers = results.flatMap((r) => (r.data ?? []).map((row) => row.protocol_number));
const unique = new Set(numbers);
console.log(
  JSON.stringify({ total, ok: numbers.length, unicos: unique.size, erros: errors.length }),
);
if (errors.length || unique.size !== total) {
  console.error('FALHOU', errors.slice(0, 3));
  process.exit(1);
}
console.log('CA-01 atendido: protocolos únicos sob concorrência.');
