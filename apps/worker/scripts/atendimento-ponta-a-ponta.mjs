// Teste de ponta a ponta do atendimento SEM credenciais externas (Supabase local + seed + `pnpm env:local`).
// Faz o papel da Edge Function: grava o webhook com a chave de serviço local, como ela faria após validar a assinatura.
// Verifica: deduplicação do webhook (CA-02), risco (RN-20/21), IA não configurada → humano, WhatsApp não configurado
// → falha visível, portal com resposta humana entregue.
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

process.loadEnvFile('.env.local');
const URL = process.env.VITE_SUPABASE_URL;
const service = createClient(URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const ORG = '00000000-0000-4000-8000-000000000001';
const fail = (m) => {
  console.error('FALHOU:', m);
  process.exit(1);
};

// Número de WhatsApp de TESTE vinculado à organização (como a tela Integrações fará)
await service
  .from('integrations')
  .update({ details: { phone_number_id: 'PNID-LOCAL-TESTE' } })
  .eq('organization_id', ORG)
  .eq('kind', 'whatsapp');

const payload = (id, from, body) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'WABA-TESTE',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: 'PNID-LOCAL-TESTE' },
            contacts: [{ wa_id: from, profile: { name: 'Contato de teste' } }],
            messages: [
              {
                from,
                id,
                timestamp: String(Math.floor(Date.now() / 1000)),
                type: 'text',
                text: { body },
              },
            ],
          },
        },
      ],
    },
  ],
});
const stamp = Date.now();
async function ingest(id, from, body) {
  const { data, error } = await service.rpc('webhook_ingest', {
    p_provider: 'meta',
    p_external_id: id,
    p_kind: 'message',
    p_signature_valid: true,
    p_payload: payload(id, from, body),
  });
  if (error) fail(error.message);
  return data;
}

await ingest(
  `wamid.normal.${stamp}`,
  '5547999992210',
  'Bom dia, o carregador do condomínio aparece offline',
);
const dup = await ingest(
  `wamid.normal.${stamp}`,
  '5547999992210',
  'Bom dia, o carregador do condomínio aparece offline',
);
if (!dup.duplicate) fail('webhook repetido não foi reconhecido');
await ingest(`wamid.risco.${stamp}`, '5541988887766', 'Está saindo fumaça do carregador!');

// Portal: cliente A escreve
const portal = createClient(URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});
await portal.auth.signInWithPassword({
  email: 'cliente.a@demo.elbratec.local',
  password: 'Elbratec@demo1',
});
const { data: pm, error: pe } = await portal.rpc('portal_send_message', {
  p_body: 'Olá, preciso de ajuda com a recarga',
});
if (pe) fail(pe.message);

execSync('pnpm --filter @elbratec/worker run:once', {
  stdio: 'inherit',
  env: {
    ...process.env,
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_AUTH_TOKEN: '',
    WHATSAPP_ACCESS_TOKEN: '',
  },
});

const { data: convs } = await service
  .from('conversations')
  .select('id, channel, external_ref, control_mode, needs_human, risk_flag, current_ticket_id')
  .eq('organization_id', ORG);
const normal = convs.find((c) => c.external_ref === '+5547999992210');
const risco = convs.find((c) => c.external_ref === '+5541988887766');
const portalConv = convs.find((c) => c.channel === 'portal');
const { count: msgCount } = await service
  .from('messages')
  .select('id', { count: 'exact', head: true })
  .eq('provider_message_id', `wamid.normal.${stamp}`);
const { data: note } = await service
  .from('messages')
  .select('body')
  .eq('conversation_id', normal.id)
  .eq('is_internal_note', true);
const { data: ticket } = await service
  .from('tickets')
  .select('protocol_number, priority, priority_locked')
  .eq('id', risco.current_ticket_id)
  .single();
const { data: safety } = await service
  .from('messages')
  .select('status, error')
  .eq('conversation_id', risco.id)
  .eq('author_kind', 'system')
  .single();
const { data: runs } = await service.from('ai_runs').select('outcome').eq('organization_id', ORG);

// Atendente assume a conversa do portal e responde
const staff = createClient(URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});
await staff.auth.signInWithPassword({
  email: 'atendente@demo.elbratec.local',
  password: 'Elbratec@demo1',
});
const t1 = await staff.rpc('conversation_take_over', { p_conversation: portalConv.id });
if (t1.error) fail(t1.error.message);
const s1 = await staff.rpc('conversation_send_human', {
  p_conversation: portalConv.id,
  p_body: 'Olá! Sou o Carlos, da Elbratec. Como posso ajudar?',
});
if (s1.error) fail(s1.error.message);
execSync('pnpm --filter @elbratec/worker run:once', { stdio: 'ignore' });
const { data: seen } = await portal
  .from('messages')
  .select('author_kind, status, body')
  .eq('conversation_id', portalConv.id)
  .order('created_at');

const result = {
  webhook_duplicado: dup.duplicate,
  mensagens_com_mesmo_id: msgCount,
  conversa_normal: {
    controle: normal.control_mode,
    aguardando_humano: normal.needs_human,
    nota: note?.[0]?.body,
  },
  conversa_risco: {
    controle: risco.control_mode,
    protocolo: ticket.protocol_number,
    prioridade: ticket.priority,
    travada: ticket.priority_locked,
    mensagem_seguranca: safety,
  },
  execucoes_ia: runs.map((r) => r.outcome),
  portal_visto_pelo_cliente: seen.map((m) => `${m.author_kind}:${m.status}`),
};
console.log(JSON.stringify(result, null, 1));
const ok =
  msgCount === 1 &&
  normal.control_mode === 'human' &&
  normal.needs_human &&
  /indisponível/.test(note?.[0]?.body ?? '') &&
  risco.control_mode === 'human' &&
  ticket.priority === 'critica' &&
  ticket.priority_locked &&
  safety.status === 'failed' &&
  /não configurado/.test(safety.error) &&
  runs.filter((r) => r.outcome === 'nao_configurado').length === 2 &&
  seen.some((m) => m.author_kind === 'human' && m.status === 'delivered');
if (!ok) fail('resultado diferente do esperado');
console.log('Atendimento de ponta a ponta: OK');
