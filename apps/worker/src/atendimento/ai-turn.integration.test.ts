/**
 * Integração: turno da IA contra o BANCO LOCAL real (Supabase + seed), com provedor de IA roteirizado (mock de teste).
 * Rodar com: INTEGRATION=1 pnpm --filter @elbratec/worker test   (precisa de `pnpm env:local`)
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import type Anthropic from '@anthropic-ai/sdk';
import { MockScriptedLlm, text, toolUse } from '../../../../packages/ai/src/__mocks__/scripted-llm';
import { createLogger } from '../logger';
import { handleAiTurn } from './ai-turn';

const envFile = resolve(import.meta.dirname, '../../../../.env.local');
if (process.env.INTEGRATION === '1' && existsSync(envFile)) process.loadEnvFile(envFile);
const enabled =
  process.env.INTEGRATION === '1' &&
  Boolean(process.env.DATABASE_URL_AI_WORKER && process.env.DATABASE_URL_JOB_WORKER);

const ORG = '00000000-0000-4000-8000-000000000001';
const logger = createLogger('error');

describe.skipIf(!enabled)('turno da IA no banco real', () => {
  const ai = postgres(process.env.DATABASE_URL_AI_WORKER ?? '', { prepare: false, max: 2 });
  const job = postgres(process.env.DATABASE_URL_JOB_WORKER ?? '', { prepare: false, max: 2 });
  // Só para simular a ação de um atendente no teste (o worker nunca usa este acesso)
  const admin = postgres(
    process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  afterAll(async () => Promise.all([ai.end(), job.end(), admin.end()]));

  async function inbound(body: string) {
    const id = `wamid.integ.${Date.now()}.${Math.random()}`;
    const [r] = await job<{ r: { conversation_id: string; message_id: string } }[]>`
      select jobs_api.inbound_message(${ORG}, 'whatsapp', '+5548977776655', 'Helena', 'text', ${body}, 'meta', ${id}, now()) as r`;
    const [c] = await ai<
      { ctx: { control_version: number; control_mode: string } }[]
    >`select ai_api.context(${r!.r.conversation_id}) as ctx`;
    return {
      conversation_id: r!.r.conversation_id,
      message_id: r!.r.message_id,
      control_version: c!.ctx.control_version,
    };
  }
  async function reset(conversationId: string) {
    await admin`select private.set_control(${conversationId}, 'ai', null, 'system', 'teste')`;
  }

  it('responde usando ferramentas e enfileira a resposta para envio', async () => {
    const j0 = await inbound('Olá');
    await reset(j0.conversation_id);
    const j = await inbound('O inversor aparece offline no aplicativo');
    const llm = new MockScriptedLlm([
      {
        stop_reason: 'tool_use',
        content: [
          toolUse('t1', 'abrir_ou_retomar_protocolo', {
            setor: 'solar',
            classificacao: 'SUP',
            assunto: 'Inversor offline no app',
            descricao: 'Cliente relata inversor offline',
          }),
        ],
      },
      {
        stop_reason: 'end_turn',
        content: [
          text(
            'Registrei seu atendimento. O display do inversor mostra alguma mensagem de geração?',
          ),
        ],
      },
    ]);
    await handleAiTurn(ai, llm, j, logger);
    const [o] =
      await admin`select o.status, m.body from public.outbox o join public.messages m on m.id = o.message_id
                            where o.conversation_id = ${j.conversation_id} and o.author_kind = 'ai' order by o.created_at desc limit 1`;
    expect(o).toMatchObject({
      status: 'pendente',
      body: expect.stringContaining('display do inversor'),
    });
    const [t] =
      await admin`select t.priority, d.code from public.conversations c join public.tickets t on t.id = c.current_ticket_id
                            join public.departments d on d.id = t.department_id where c.id = ${j.conversation_id}`;
    expect(t).toMatchObject({ code: 'solar' });
    const [run] =
      await admin`select outcome, input_tokens from public.ai_runs where message_id = ${j.message_id}`;
    expect(run).toMatchObject({ outcome: 'respondido', input_tokens: 20 });
  });

  it('CA-12: atendente assume durante a geração → a resposta da IA é descartada', async () => {
    const j = await inbound('Preciso de ajuda com o inversor de novo');
    class TakeoverDuringCall extends MockScriptedLlm {
      override async create(
        ...args: Parameters<MockScriptedLlm['create']>
      ): Promise<Anthropic.Beta.BetaMessage> {
        await admin`select private.set_control(${j.conversation_id}, 'human', null, 'human', 'Atendente assumiu durante a geração')`;
        return super.create(...args);
      }
    }
    const llm = new TakeoverDuringCall([
      { stop_reason: 'end_turn', content: [text('Resposta automática que não pode sair')] },
    ]);
    await handleAiTurn(ai, llm, j, logger);
    const [row] = await admin<{ n: number }[]>`select count(*)::int as n from public.messages
      where conversation_id = ${j.conversation_id} and author_kind = 'ai' and body like 'Resposta automática que não pode sair%' and status <> 'cancelled'`;
    expect(row?.n).toBe(0);
    const [run] =
      await admin`select outcome from public.ai_runs where message_id = ${j.message_id}`;
    expect(run).toMatchObject({ outcome: 'descartado_controle' });
  });

  it('job de uma versão antiga do controle nem chama o provedor', async () => {
    const j = await inbound('Mensagem com versão antiga');
    await admin`select private.set_control(${j.conversation_id}, 'human', null, 'human', 'teste')`;
    const llm = new MockScriptedLlm([]);
    await handleAiTurn(ai, llm, j, logger);
    expect(llm.requests).toHaveLength(0);
    await reset(j.conversation_id);
  });

  it('resposta bloqueada pelo validador não sai e vai para humano', async () => {
    const j = await inbound('Minha garantia vale?');
    const llm = new MockScriptedLlm([
      { stop_reason: 'end_turn', content: [text('Sua garantia foi aprovada!')] },
    ]);
    await handleAiTurn(ai, llm, j, logger);
    const [c] =
      await admin`select control_mode, needs_human from public.conversations where id = ${j.conversation_id}`;
    expect(c).toMatchObject({ control_mode: 'human', needs_human: true });
    const [run] =
      await admin`select outcome from public.ai_runs where message_id = ${j.message_id}`;
    expect(run).toMatchObject({ outcome: 'bloqueado_validador' });
    await reset(j.conversation_id);
  });

  it('conduz o POP-ECO-001 aprovado pelo motor do banco (passo decidido pelo sistema)', async () => {
    await admin`update public.checklist_versions set status = 'aprovado', approved_at = now()
                where status = 'rascunho' and template_id = (select id from public.checklist_templates where code = 'POP-ECO-001')
                  and not exists (select 1 from public.checklist_versions v2 where v2.template_id = checklist_versions.template_id and v2.status = 'aprovado')`;
    const j0 = await inbound('Meu carregador está offline na plataforma');
    await reset(j0.conversation_id);
    const j = await inbound('Ele está no Wi-Fi e funcionava antes');
    // protocolo + checklist iniciados pela IA nesta conversa
    const [t] =
      await ai`select ai_api.open_or_resume_ticket(${j.conversation_id}, 'ecocharge', 'SUP', 'Carregador offline', 'teste') as r`;
    expect(t?.r).toBeTruthy();
    const [st] = await ai<{ r: { ok: boolean; passo: { run_id: string; item: string } } }[]>`
      select ai_api.checklist_start(${j.conversation_id}, 'POP-ECO-001') as r`;
    expect(st!.r.passo.item).toBe('P0');
    const llm = new MockScriptedLlm([
      {
        stop_reason: 'tool_use',
        content: [
          toolUse('t1', 'registrar_resultado_checklist', {
            execucao: st!.r.passo.run_id,
            item: 'P0',
            resultado: 'aprovado',
            observacao: 'Wi-Fi, parou após troca do roteador',
            fatos: [{ nome: 'conexao', valor: 'wifi' }],
          }),
        ],
      },
      {
        stop_reason: 'end_turn',
        content: [text('Obrigado. No app, confira se o nome da rede Wi-Fi está correto.')],
      },
    ]);
    const { ctx } = (
      await ai<
        { ctx: { checklists_em_andamento: unknown[]; control_version: number } }[]
      >`select ai_api.context(${j.conversation_id}) as ctx`
    )[0]!;
    expect(ctx.checklists_em_andamento).toHaveLength(1);
    await handleAiTurn(ai, llm, { ...j, control_version: ctx.control_version }, logger);
    const [run] =
      await admin`select current_item_code, facts ->> 'conexao' as conexao, started_by_kind from public.checklist_runs where id = ${st!.r.passo.run_id}`;
    expect(run).toMatchObject({ current_item_code: 'P1', conexao: 'wifi', started_by_kind: 'ai' });
    // o contexto do modelo trouxe o passo atual e a instrução para o cliente
    const sys = llm.requests[0]!.messages.at(-1)!;
    expect(JSON.stringify(sys.content)).toContain('Passo atual P0');
  });
});
