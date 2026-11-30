/**
 * Integração: sugestão ao atendente contra o banco local, com provedor de IA roteirizado (mock de teste).
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { MockScriptedLlm, text } from '../../../../packages/ai/src/__mocks__/scripted-llm';
import { createLogger } from '../logger';
import { handleSuggestion } from './suggest';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled =
  process.env.INTEGRATION === '1' &&
  Boolean(process.env.DATABASE_URL_AI_WORKER && process.env.DATABASE_URL_JOB_WORKER);
const ORG = '00000000-0000-4000-8000-000000000001';
const logger = createLogger('error');

describe.skipIf(!enabled)('sugestão ao atendente no banco real', () => {
  const ai = postgres(process.env.DATABASE_URL_AI_WORKER ?? '', { prepare: false, max: 2 });
  const job = postgres(process.env.DATABASE_URL_JOB_WORKER ?? '', { prepare: false, max: 2 });
  const admin = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
    prepare: false,
    max: 1,
  });
  afterAll(async () => Promise.all([ai.end(), job.end(), admin.end()]));

  async function humanConversation(body: string) {
    const phone = `+55489${Math.floor(Math.random() * 1e8)
      .toString()
      .padStart(8, '0')}`;
    const [r] = await job<{ r: { conversation_id: string } }[]>`
      select jobs_api.inbound_message(${ORG}, 'whatsapp', ${phone}, 'Cliente sugestão', 'text', 'Oi', 'meta', ${`wamid.s.${Date.now()}.${Math.random()}`}, now()) as r`;
    const id = r!.r.conversation_id;
    await admin`select private.set_control(${id}, 'human', '10000000-0000-4000-8000-000000000005', 'human', 'teste')`;
    await job`select jobs_api.inbound_message(${ORG}, 'whatsapp', ${phone}, 'Cliente sugestão', 'text', ${body}, 'meta', ${`wamid.s.${Date.now()}.${Math.random()}`}, now())`;
    const [s] =
      await admin`select id from public.ai_suggestions where conversation_id = ${id} and status = 'gerando'`;
    return { conversationId: id, suggestionId: s!.id as string };
  }

  it('gera a sugestão estruturada e não envia nada ao cliente', async () => {
    const { conversationId, suggestionId } = await humanConversation(
      'O carregador parou de conectar no wifi',
    );
    const llm = new MockScriptedLlm([
      {
        stop_reason: 'end_turn',
        content: [
          text(
            JSON.stringify({
              resposta_sugerida:
                'Entendi. Pode me enviar um print da tela de rede do app, sem a senha?',
              proximas_perguntas: ['Trocou o roteador recentemente?'],
              testes_sugeridos: [
                { teste: 'Conferir o nome da rede no app', somente_tecnico: false },
              ],
              possiveis_solucoes: [],
              documentos: [],
              fotos_necessarias: ['Tela de rede do app (sem senha)'],
              interpretacao_evidencias: '',
              pendencias: ['Sem conhecimento validado sobre este modelo'],
              prioridade: { nivel: 'normal', motivo: 'sem risco relatado' },
              diagnostico_preliminar: {
                categoria: 'rede_ocpp',
                resumo: 'Possível troca de rede',
                confianca: 'baixa',
              },
              encaminhamento: { setor: null, motivo: '' },
            }),
          ),
        ],
      },
    ]);
    await handleSuggestion(ai, llm, { suggestion_id: suggestionId }, logger);
    const [s] =
      await admin`select status, content ->> 'resposta_sugerida' as r, model from public.ai_suggestions where id = ${suggestionId}`;
    expect(s).toMatchObject({
      status: 'pronta',
      r: expect.stringContaining('print da tela de rede'),
    });
    // o contexto enviado ao modelo traz a conversa e as fontes como dado
    expect(JSON.stringify(llm.requests[0]!.messages)).toContain('parou de conectar no wifi');
    const [{ n }] =
      (await admin`select count(*)::int as n from public.outbox where conversation_id = ${conversationId} and author_kind = 'ai'`) as unknown as [
        { n: number },
      ];
    expect(n).toBe(0);
  });

  it('sem IA configurada: sugestão marcada como não configurada', async () => {
    const { suggestionId } = await humanConversation('Preciso de ajuda');
    await handleSuggestion(ai, null, { suggestion_id: suggestionId }, logger);
    const [s] =
      await admin`select status, error from public.ai_suggestions where id = ${suggestionId}`;
    expect(s).toMatchObject({ status: 'nao_configurado', error: 'IA não configurada' });
  });
});
