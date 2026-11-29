import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

/**
 * Ferramentas da assistente de atendimento (docs/IA_E_RAG.md §2). Cada uma corresponde a uma função
 * ai_api no banco, que confere escopo e regras. NÃO existem ferramentas para decidir garantia,
 * autorizar reparo/despesa, publicar conteúdo, mudar permissões ou emitir comando OCPP.
 */
const DEPARTMENTS = [
  'ecocharge',
  'solar',
  'bess',
  'projetos',
  'laudos',
  'medicoes',
  'suporte_tecnico',
  'outros',
] as const;
const CLASSIFICATIONS = ['SUP', 'GAR', 'INS', 'MAN', 'COM', 'INF'] as const;
const FAMILIES = ['ac', 'dc', 'split', 'inversor', 'bess', 'qualquer'] as const;
// Somente transições que a IA pode pedir; o banco confere de novo (RN-11)
const AI_STATUSES = [
  'aguardando_identificacao',
  'aguardando_evidencias',
  'aguardando_teste_cliente',
  'evidencias_em_analise',
  'aguardando_parecer_tecnico',
  'aguardando_confirmacao',
  'resolvido',
] as const;

export const ToolInputs = {
  buscar_base_tecnica: z
    .object({ consulta: z.string().min(2).max(300), familia: z.enum(FAMILIES) })
    .strict(),
  identificar_cliente: z.object({ fator: z.string().min(3).max(60) }).strict(),
  abrir_ou_retomar_protocolo: z
    .object({
      setor: z.enum(DEPARTMENTS),
      classificacao: z.enum(CLASSIFICATIONS),
      assunto: z.string().min(3).max(200),
      descricao: z.string().max(2000),
    })
    .strict(),
  mudar_status_protocolo: z
    .object({ status: z.enum(AI_STATUSES), motivo: z.string().max(500) })
    .strict(),
  encaminhar_para_humano: z.object({ motivo: z.string().min(3).max(500) }).strict(),
  sinalizar_risco: z.object({ motivo: z.string().min(3).max(500) }).strict(),
} as const;

export type ToolName = keyof typeof ToolInputs;
export type ToolInput<N extends ToolName> = z.infer<(typeof ToolInputs)[N]>;

function obj(properties: Record<string, unknown>, required: string[]) {
  return { type: 'object' as const, properties, required, additionalProperties: false };
}

export const TOOL_DEFINITIONS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'buscar_base_tecnica',
    description:
      'Busca trechos APROVADOS de manuais e artigos publicados liberados para clientes. Use antes de responder dúvidas técnicas. Devolve fonte, versão e página. Se vier vazio, não há informação validada: diga isso e encaminhe.',
    input_schema: obj(
      { consulta: { type: 'string' }, familia: { type: 'string', enum: [...FAMILIES] } },
      ['consulta', 'familia'],
    ),
    strict: true,
  },
  {
    name: 'identificar_cliente',
    description:
      'Confirma a identidade do cliente com um fator: número de série de um equipamento dele ou os 4 últimos dígitos do CPF/CNPJ. Necessário antes de informar dados de equipamentos ou protocolos.',
    input_schema: obj({ fator: { type: 'string' } }, ['fator']),
    strict: true,
  },
  {
    name: 'abrir_ou_retomar_protocolo',
    description:
      'Abre um protocolo para a ocorrência ou devolve o que já está aberto nesta conversa. O número vem do sistema: nunca invente um.',
    input_schema: obj(
      {
        setor: { type: 'string', enum: [...DEPARTMENTS] },
        classificacao: { type: 'string', enum: [...CLASSIFICATIONS] },
        assunto: { type: 'string' },
        descricao: { type: 'string' },
      },
      ['setor', 'classificacao', 'assunto', 'descricao'],
    ),
    strict: true,
  },
  {
    name: 'mudar_status_protocolo',
    description:
      'Atualiza o status do protocolo da conversa. Use "resolvido" somente depois que o cliente confirmar que o problema foi resolvido.',
    input_schema: obj(
      { status: { type: 'string', enum: [...AI_STATUSES] }, motivo: { type: 'string' } },
      ['status', 'motivo'],
    ),
    strict: true,
  },
  {
    name: 'encaminhar_para_humano',
    description:
      'Passa a conversa para um atendente. Use quando o cliente pedir, quando não houver informação validada, quando o caso exigir decisão humana (garantia, reparo, visita, custo) ou quando não for possível concluir com segurança.',
    input_schema: obj({ motivo: { type: 'string' } }, ['motivo']),
    strict: true,
  },
  {
    name: 'sinalizar_risco',
    description:
      'Use IMEDIATAMENTE se houver qualquer sinal de choque, fumaça, fogo, cheiro de queimado, falha de isolamento ou dano perigoso. Interrompe o atendimento automático e aciona a equipe técnica.',
    input_schema: obj({ motivo: { type: 'string' } }, ['motivo']),
    strict: true,
  },
];

/** Executor das ferramentas. Em produção, chama as funções ai_api do banco (apps/worker). */
export interface ToolExecutor {
  run<N extends ToolName>(name: N, input: ToolInput<N>): Promise<unknown>;
}

/** Ferramentas que encerram a participação da IA na conversa */
export const TERMINAL_TOOLS: ReadonlySet<ToolName> = new Set([
  'encaminhar_para_humano',
  'sinalizar_risco',
]);
