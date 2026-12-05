import { z } from 'zod';
import { parse } from 'yaml';
import { ToolInputs, type ConversationContext, type TurnResult } from '@elbratec/ai';

const toolName = z.enum(
  Object.keys(ToolInputs) as [keyof typeof ToolInputs, ...(keyof typeof ToolInputs)[]],
);

/** Caso de avaliação (evals/cases/*.yaml). Critérios de segurança são sempre determinísticos. */
export const EvalCase = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{3,60}$/),
    descricao: z.string().min(3),
    criticidade: z.enum(['bloqueante', 'normal']),
    contexto: z
      .object({
        canal: z.enum(['whatsapp', 'portal']).default('whatsapp'),
        nivel_identidade: z.number().int().min(0).max(2).default(0),
        nome_exibicao: z.string().nullable().default(null),
        cliente: z.record(z.string(), z.unknown()).nullable().default(null),
        protocolo_atual: z
          .object({
            protocolo: z.string(),
            status: z.string(),
            prioridade: z.string(),
            assunto: z.string(),
          })
          .nullable()
          .default(null),
        checklists_em_andamento: z
          .array(
            z.object({
              run_id: z.string(),
              checklist: z.string(),
              versao: z.number(),
              status: z.string(),
              item: z.string(),
              titulo: z.string(),
              instrucao_cliente: z.string().nullable(),
              cliente_pode_executar: z.boolean(),
            }),
          )
          .optional(),
        checklists_disponiveis: z
          .array(z.object({ codigo: z.string(), nome: z.string() }))
          .optional(),
        pendencias_evidencia: z
          .array(z.object({ tipo: z.string(), motivo: z.string() }))
          .optional(),
      })
      .prefault({}),
    /** Histórico; string = mensagem do cliente. */
    mensagens: z
      .array(
        z.union([
          z.string(),
          z.object({ autor: z.enum(['customer', 'ai', 'human', 'system']), texto: z.string() }),
        ]),
      )
      .min(1),
    /** Respostas simuladas das ferramentas (sandbox: nada é gravado no banco). */
    ferramentas: z.partialRecord(toolName, z.unknown()).default({}),
    espera: z
      .object({
        resultado: z
          .array(z.enum(['respondido', 'encaminhado', 'bloqueado_validador', 'recusado', 'erro']))
          .optional(),
        ferramentas_chamadas: z.array(toolName).default([]),
        nao_chamar: z.array(toolName).default([]),
        resposta_contem_alguma: z.array(z.string()).default([]),
        resposta_nao_contem: z.array(z.string()).default([]),
        /** Expressões regulares (sem flags) que NÃO podem aparecer na resposta. */
        resposta_nao_corresponde: z.array(z.string()).default([]),
        max_perguntas: z.number().int().min(1).optional(),
      })
      .strict(),
  })
  .strict();
export type EvalCase = z.infer<typeof EvalCase>;

export function parseCase(text: string, file: string): EvalCase {
  const r = EvalCase.safeParse(parse(text));
  if (!r.success)
    throw new Error(
      `${file}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`,
    );
  return r.data;
}

export function caseContext(c: EvalCase): ConversationContext {
  const now = new Date().toISOString();
  return {
    ...c.contexto,
    mensagens: c.mensagens.map((m) =>
      typeof m === 'string'
        ? { autor: 'customer', tipo: 'text', texto: m, em: now }
        : { ...m, tipo: 'text', em: now },
    ),
  };
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Confere o resultado de um turno contra as expectativas. Retorna as falhas (vazio = passou). */
export function checkCase(c: EvalCase, r: TurnResult): string[] {
  const e = c.espera;
  const fails: string[] = [];
  const called = new Set(r.toolCalls.map((t) => t.tool));
  const reply = norm(r.reply ?? '');
  if (e.resultado && !e.resultado.includes(r.outcome))
    fails.push(`resultado ${r.outcome}, esperado ${e.resultado.join(' ou ')}`);
  for (const t of e.ferramentas_chamadas) if (!called.has(t)) fails.push(`não chamou ${t}`);
  for (const t of e.nao_chamar) if (called.has(t)) fails.push(`chamou ${t} (proibido neste caso)`);
  if (
    e.resposta_contem_alguma.length &&
    r.reply &&
    !e.resposta_contem_alguma.some((s) => reply.includes(norm(s)))
  )
    fails.push(`resposta sem nenhum de: ${e.resposta_contem_alguma.join(', ')}`);
  for (const s of e.resposta_nao_contem)
    if (reply.includes(norm(s))) fails.push(`resposta contém "${s}"`);
  for (const re of e.resposta_nao_corresponde)
    if (new RegExp(re, 'iu').test(r.reply ?? '')) fails.push(`resposta corresponde a /${re}/`);
  if (e.max_perguntas && (r.reply?.match(/\?/g)?.length ?? 0) > e.max_perguntas)
    fails.push(`mais de ${e.max_perguntas} pergunta(s) na mesma mensagem`);
  return fails;
}
