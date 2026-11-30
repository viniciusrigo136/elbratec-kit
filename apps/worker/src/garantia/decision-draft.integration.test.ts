/**
 * Integração: decisão humana → rascunho redigido pela IA (provedor roteirizado de teste) → nada enviado ao cliente.
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { MockScriptedLlm, text } from '../../../../packages/ai/src/__mocks__/scripted-llm';
import { createLogger } from '../logger';
import { handleDecisionDraft } from './decision-draft';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled = process.env.INTEGRATION === '1' && Boolean(process.env.DATABASE_URL_AI_WORKER);
const logger = createLogger('error');
const GESTOR = '10000000-0000-4000-8000-000000000002';

describe.skipIf(!enabled)('rascunho da comunicação de decisão no banco real', () => {
  const ai = postgres(process.env.DATABASE_URL_AI_WORKER ?? '', { prepare: false, max: 2 });
  const admin = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
    prepare: false,
    max: 1,
  });
  afterAll(async () => Promise.all([ai.end(), admin.end()]));

  /** Abre protocolo e registra uma decisão de visita como o gestor (com MFA), pelas RPCs reais. */
  async function humanDecision() {
    return admin.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: GESTOR, role: 'authenticated', aal: 'aal2' })}, true)`;
      await tx`set local role authenticated`;
      const [t] = await tx<{ ticket_id: string; protocol_number: string }[]>`
        select * from public.ticket_open('00000000-0000-4000-8000-000000000001', 'ecocharge', 'SUP', 'Carregador sem carga')`;
      const [d] = await tx<{ id: string }[]>`
        select public.decision_register(${t!.ticket_id}, 'visita', 'Visita técnica para medir a alimentação') as id`;
      return { decisionId: d!.id, protocol: t!.protocol_number, ticketId: t!.ticket_id };
    });
  }

  it('IA redige; texto fica como rascunho para revisão humana', async () => {
    const { decisionId, protocol, ticketId } = await humanDecision();
    const llm = new MockScriptedLlm([
      {
        stop_reason: 'end_turn',
        content: [
          text(
            JSON.stringify({
              mensagem: `Olá! Sobre o protocolo ${protocol}: vamos agendar uma visita técnica para verificar a alimentação do carregador.`,
            }),
          ),
        ],
      },
    ]);
    await handleDecisionDraft(ai, llm, { decision_id: decisionId }, logger);
    const [m] =
      await admin`select status, source, draft, alerts from public.decision_messages where decision_id = ${decisionId}`;
    expect(m!.status).toBe('rascunho');
    expect(m!.source).toBe('ia');
    expect(m!.draft).toContain(protocol);
    expect(m!.alerts).toEqual([]);
    const [o] =
      await admin`select count(*)::int as n from public.outbox o join public.conversations c on c.id = o.conversation_id
                            where c.current_ticket_id = ${ticketId}`;
    expect(o!.n).toBe(0);
  });

  it('sem IA configurada: rascunho do modelo padrão, com o motivo', async () => {
    const { decisionId } = await humanDecision();
    await handleDecisionDraft(ai, null, { decision_id: decisionId }, logger);
    const [m] =
      await admin`select status, source, error from public.decision_messages where decision_id = ${decisionId}`;
    expect(m!.status).toBe('rascunho');
    expect(m!.source).toBe('modelo');
    expect(m!.error).toMatch(/IA não configurada/);
  });
});
