// Teste de carga do webhook do WhatsApp (TESTES_E_HOMOLOGACAO.md §3.5): N conversas, M mensagens/s, assinatura válida.
// Mede a latência do webhook (p50/p95/p99) e, com DATABASE_URL, se a fila "inbound" esvazia sem acúmulo > 2 min.
//
// Uso (local, com `supabase functions serve --env-file <arquivo com WHATSAPP_APP_SECRET de TESTE>` e o worker rodando):
//   WEBHOOK_URL=http://127.0.0.1:54321/functions/v1/whatsapp-webhook WEBHOOK_SECRET=<segredo de teste> \
//   PHONE_NUMBER_ID=PNID-LOCAL-TESTE DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   node apps/worker/scripts/carga-webhook.mjs --conversas 200 --taxa 20 --segundos 30
// Em homologação: use o número de TESTE e o segredo do app de teste. Nunca rode contra produção.
//
// Modo "rpc" (só LOCAL, quando a Edge Function não puder rodar): chama o mesmo passo de banco que a função chama
// (webhook_ingest) com a chave de serviço LOCAL — mede gravação + fila + worker, sem a verificação de assinatura:
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<chave local> node apps/worker/scripts/carga-webhook.mjs --modo rpc
import { createHmac, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    conversas: { type: 'string', default: '200' },
    taxa: { type: 'string', default: '20' },
    segundos: { type: 'string', default: '30' },
    'espera-fila': { type: 'string', default: '180' },
    modo: { type: 'string', default: 'webhook' },
  },
});
const URL_ = process.env.WEBHOOK_URL;
const SECRET = process.env.WEBHOOK_SECRET;
const PNID = process.env.PHONE_NUMBER_ID ?? 'PNID-LOCAL-TESTE';
const RPC = a.modo === 'rpc';
if (RPC && !/127\.0\.0\.1|localhost/.test(process.env.SUPABASE_URL ?? '')) {
  console.error('Modo rpc só contra o Supabase LOCAL.');
  process.exit(2);
}
if (!RPC && (!URL_ || !SECRET)) {
  console.error('Defina WEBHOOK_URL e WEBHOOK_SECRET (segredo de TESTE).');
  process.exit(2);
}
if (!RPC && /prod/i.test(URL_) && !process.env.CARGA_CONFIRMO_NAO_E_PRODUCAO) {
  console.error('URL parece de produção. Teste de carga só em local/homologação.');
  process.exit(2);
}
const conversas = Number(a.conversas);
const taxa = Number(a.taxa);
const total = taxa * Number(a.segundos);
const run = Date.now().toString(36);
const phones = Array.from(
  { length: conversas },
  (_, i) => `55489${String(70000000 + i).padStart(8, '0')}`,
);

function payload(i) {
  const from = phones[i % conversas];
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA-CARGA',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: PNID },
              contacts: [{ wa_id: from, profile: { name: `Carga ${i % conversas}` } }],
              messages: [
                {
                  from,
                  id: `wamid.carga.${run}.${i}.${randomUUID()}`,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: 'text',
                  text: { body: `Mensagem de carga ${i}: o carregador está sem conexão` },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

const lat = [];
let erros = 0;
const status = new Map();
async function send(i) {
  const body = payload(i);
  const t0 = performance.now();
  try {
    const r = RPC
      ? await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/webhook_ingest`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            apikey: process.env.SUPABASE_SECRET_KEY,
            authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
          },
          body: JSON.stringify({
            p_provider: 'meta',
            p_external_id: `carga:${run}:${i}`,
            p_kind: 'message',
            p_signature_valid: true,
            p_payload: JSON.parse(body),
          }),
        })
      : await fetch(URL_, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-hub-signature-256':
              'sha256=' + createHmac('sha256', SECRET).update(body).digest('hex'),
          },
          body,
        });
    await r.text();
    status.set(r.status, (status.get(r.status) ?? 0) + 1);
    if (r.status !== 200) erros++;
  } catch {
    erros++;
    status.set('rede', (status.get('rede') ?? 0) + 1);
  }
  lat.push(performance.now() - t0);
}

const inicio = performance.now();
const pend = [];
for (let i = 0; i < total; i++) {
  const alvo = inicio + (i * 1000) / taxa; // ritmo constante
  const agora = performance.now();
  if (alvo > agora) await new Promise((r) => setTimeout(r, alvo - agora));
  pend.push(send(i));
}
await Promise.all(pend);
const dur = (performance.now() - inicio) / 1000;
lat.sort((x, y) => x - y);
const pct = (p) => lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))].toFixed(0);
const res = {
  modo: RPC ? 'rpc (local, sem Edge Function)' : 'webhook',
  enviadas: total,
  conversas,
  taxa_alvo: taxa,
  taxa_real: +(total / dur).toFixed(1),
  erros,
  status: Object.fromEntries(status),
  p50_ms: +pct(50),
  p95_ms: +pct(95),
  p99_ms: +pct(99),
};

// Fila: esvazia? Alguma mensagem esperou mais de 2 min?
if (process.env.DATABASE_URL) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  const limite = Date.now() + Number(a['espera-fila']) * 1000;
  let maxIdade = 0;
  let restantes = -1;
  while (Date.now() < limite) {
    const [q] =
      await sql`select count(*)::int as n, coalesce(extract(epoch from now() - min(enqueued_at)), 0)::int as idade from pgmq.q_inbound`;
    maxIdade = Math.max(maxIdade, q.idade);
    restantes = q.n;
    if (q.n === 0) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const [c] =
    await sql`select count(*)::int as n from public.messages where provider_message_id like ${`wamid.carga.${run}.%`}`;
  res.fila_restante = restantes;
  res.fila_maior_espera_s = maxIdade;
  res.mensagens_gravadas = c.n;
  await sql.end();
}
console.log(JSON.stringify(res));
const ok =
  res.erros === 0 &&
  res.p95_ms < 1000 &&
  (res.fila_maior_espera_s ?? 0) <= 120 &&
  (res.fila_restante ?? 0) === 0;
console.log(
  ok
    ? 'Critérios atendidos: sem erro, p95 < 1 s, fila sem acúmulo > 2 min.'
    : 'Critérios NÃO atendidos (veja os números acima).',
);
process.exit(ok ? 0 : 1);
