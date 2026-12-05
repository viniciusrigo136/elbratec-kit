// Smoke test pós-implantação (docs/IMPLANTACAO.md §6): só leitura, não cria nem altera nada.
// Entra com uma conta de TESTE do ambiente (com MFA), confere API, permissões, sinal do worker, filas e o estado REAL
// das integrações (nada simulado como ativo). Nunca use conta pessoal de produção.
//
// Uso:
//   SMOKE_URL=https://<projeto>.supabase.co SMOKE_PUBLISHABLE_KEY=<chave pública> SMOKE_ORG=<uuid da organização> \
//   SMOKE_EMAIL=<conta de teste> SMOKE_PASSWORD=<senha> SMOKE_TOTP_SECRET=<segredo TOTP da conta de teste> \
//   node apps/worker/scripts/smoke.mjs
import { createClient } from '@supabase/supabase-js';
import { totp } from '../../../scripts/totp.mjs';

const env = (k) => {
  const v = process.env[k];
  if (!v) {
    console.error(`Falta ${k}`);
    process.exit(2);
  }
  return v;
};
const url = env('SMOKE_URL');
const sb = createClient(url, env('SMOKE_PUBLISHABLE_KEY'), { auth: { persistSession: false } });
const ORG = env('SMOKE_ORG');
const results = [];
const check = (nome, ok, detalhe = '') => {
  results.push({ nome, ok, detalhe });
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
};

// 1) Serviços respondem
const health = await fetch(`${url}/auth/v1/health`, {
  headers: { apikey: process.env.SMOKE_PUBLISHABLE_KEY },
});
check('Auth responde', health.ok, `HTTP ${health.status}`);

// 2) Login com senha + segundo fator
const { error: loginErr } = await sb.auth.signInWithPassword({
  email: env('SMOKE_EMAIL'),
  password: env('SMOKE_PASSWORD'),
});
check('Login com senha', !loginErr, loginErr?.message ?? '');
if (loginErr) process.exit(1);
const { data: factors } = await sb.auth.mfa.listFactors();
const factor = factors?.totp?.find((f) => f.status === 'verified');
if (factor) {
  let mfaOk = false;
  for (let attempt = 0; attempt < 2 && !mfaOk; attempt++) {
    const { data: ch } = await sb.auth.mfa.challenge({ factorId: factor.id });
    const { error } = await sb.auth.mfa.verify({
      factorId: factor.id,
      challengeId: ch.id,
      code: totp(env('SMOKE_TOTP_SECRET')),
    });
    mfaOk = !error;
    if (!mfaOk) await new Promise((r) => setTimeout(r, 31_000)); // código já usado nesta janela
  }
  check('Segundo fator (TOTP)', mfaOk);
} else {
  check('Segundo fator (TOTP)', false, 'conta de teste sem autenticador verificado');
}

// 3) Permissões (o banco só libera com aal2 para papéis obrigatórios)
const { data: perms, error: pErr } = await sb.rpc('my_permissions', { p_org: ORG });
check(
  'Permissões carregadas',
  !pErr && (perms?.length ?? 0) > 0,
  pErr?.message ?? `${perms?.length ?? 0} permissões`,
);

// 4) Worker vivo e filas sem acúmulo
const { data: hb, error: hbErr } = await sb.rpc('ops_worker_heartbeat', { p_org: ORG });
const idade = hb ? Math.round((Date.now() - new Date(hb).getTime()) / 60_000) : null;
check(
  'Worker deu sinal nos últimos 15 min',
  !hbErr && idade !== null && idade <= 15,
  hbErr?.message ?? (idade === null ? 'sem sinal' : `${idade} min atrás`),
);
const { data: filas, error: fErr } = await sb.rpc('ops_queue_health', { p_org: ORG });
if (fErr) check('Saúde das filas', false, fErr.message);
for (const f of filas ?? []) {
  check(
    `Fila ${f.queue}`,
    (f.oldest_seconds ?? 0) <= 120 && f.dead === 0,
    `na fila ${f.pending}, mais antiga ${f.oldest_seconds ?? 0}s, DLQ ${f.dead}`,
  );
}

// 5) Integrações: só relata o estado real (não falha por "não configurada"; falha por "erro")
const { data: integ, error: iErr } = await sb
  .from('integrations')
  .select('kind, status, last_error')
  .eq('organization_id', ORG);
if (iErr) check('Integrações', false, iErr.message);
for (const i of integ ?? []) {
  check(
    `Integração ${i.kind}`,
    i.status !== 'erro',
    i.status + (i.last_error ? ` (${i.last_error})` : ''),
  );
}

await sb.auth.signOut();
const falhas = results.filter((r) => !r.ok).length;
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nSmoke test aprovado.');
process.exit(falhas ? 1 : 0);
