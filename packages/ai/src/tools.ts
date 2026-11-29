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

const CHECKLIST_RESULTS = [
  'aprovado',
  'reprovado',
  'pendente',
  'nao_realizado',
  'nao_aplicavel',
  'evidencia_insuficiente',
  'inseguro',
] as const;
// Só evidências que o cliente pode fornecer (as de profissional o banco recusa de qualquer forma)
const CLIENT_EVIDENCE = [
  'foto_geral',
  'etiqueta',
  'display_led',
  'cabo_conector',
  'entorno_ventilacao',
  'quadro_fechado',
  'tela_app',
  'status_ocpp',
  'parametros_rede',
  'tela_veiculo',
  'video_ocorrencia',
  'nota_fiscal',
  'comissionamento',
] as const;
// "defeito_confirmado" fica de fora: só pessoa com alçada
const DIAGNOSIS_CATEGORIES = [
  'configuracao',
  'rede_ocpp',
  'instalacao',
  'veiculo',
  'limitacao',
  'software',
  'suspeita_defeito',
  'desgaste',
  'dano_externo',
  'risco',
  'inconclusivo',
] as const;
const uuid = z.string().regex(/^[0-9a-f-]{36}$/);
const fato = z
  .object({ nome: z.string().regex(/^[a-z_]{2,40}$/), valor: z.string().max(60) })
  .strict();
const hipotese = z
  .object({
    hipotese: z.string().min(3).max(300),
    favor: z.array(z.string().max(300)).max(8),
    contra: z.array(z.string().max(300)).max(8),
    confianca: z.enum(['baixa', 'media', 'alta']),
  })
  .strict();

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
  iniciar_checklist: z.object({ codigo: z.string().regex(/^[A-Za-z0-9-]{3,40}$/) }).strict(),
  registrar_resultado_checklist: z
    .object({
      execucao: uuid,
      item: z.string().regex(/^[A-Z0-9-]{1,20}$/),
      resultado: z.enum(CHECKLIST_RESULTS),
      observacao: z.string().max(1000),
      fatos: z.array(fato).max(8),
    })
    .strict(),
  registrar_reinicio: z.object({ execucao: uuid }).strict(),
  solicitar_evidencia: z
    .object({ tipo: z.enum(CLIENT_EVIDENCE), motivo: z.string().min(3).max(500) })
    .strict(),
  salvar_diagnostico_preliminar: z
    .object({
      categoria: z.enum(DIAGNOSIS_CATEGORIES),
      resumo: z.string().min(5).max(2000),
      hipoteses: z.array(hipotese).max(5),
      proximo_passo: z.string().max(500),
    })
    .strict(),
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
  {
    name: 'iniciar_checklist',
    description:
      'Inicia (ou retoma) um checklist APROVADO no protocolo da conversa. Escolha pelo sintoma entre os checklists disponíveis no contexto (ex.: POP-ECO-001 para carregador offline/internet/OCPP). Devolve o passo atual: siga a instrução para o cliente, um passo por vez.',
    input_schema: obj({ codigo: { type: 'string' } }, ['codigo']),
    strict: true,
  },
  {
    name: 'registrar_resultado_checklist',
    description:
      'Registra o resultado que o cliente informou para o passo ATUAL do checklist e devolve o próximo passo decidido pelo sistema. Use "inseguro" ou "nao_realizado" quando o cliente não puder fazer com segurança; "evidencia_insuficiente" quando a foto não permitir conclusão. Fatos: dados objetivos informados (ex.: nome "dhcp" valor "failed" quando o modo automático falhou ou voltou para Manual; nome "conexao" valor "wifi"). Se o sistema pedir espera após reinício, aguarde e pergunte de novo depois.',
    input_schema: obj(
      {
        execucao: { type: 'string' },
        item: { type: 'string' },
        resultado: { type: 'string', enum: [...CHECKLIST_RESULTS] },
        observacao: { type: 'string' },
        fatos: {
          type: 'array',
          items: obj({ nome: { type: 'string' }, valor: { type: 'string' } }, ['nome', 'valor']),
        },
      },
      ['execucao', 'item', 'resultado', 'observacao', 'fatos'],
    ),
    strict: true,
  },
  {
    name: 'registrar_reinicio',
    description:
      'Registra que o cliente acabou de religar o equipamento. O sistema conta o tempo de espera antes de permitir concluir se ficou online ou não.',
    input_schema: obj({ execucao: { type: 'string' } }, ['execucao']),
    strict: true,
  },
  {
    name: 'solicitar_evidencia',
    description:
      'Registra a pendência de uma evidência específica e pertinente ao passo atual (somente o necessário). Devolve a orientação de como fotografar. Nunca peça fotos internas, medições ou senhas.',
    input_schema: obj(
      { tipo: { type: 'string', enum: [...CLIENT_EVIDENCE] }, motivo: { type: 'string' } },
      ['tipo', 'motivo'],
    ),
    strict: true,
  },
  {
    name: 'salvar_diagnostico_preliminar',
    description:
      'Registra um diagnóstico PRELIMINAR para a equipe (nunca enviado ao cliente como conclusão). Use depois de testes e evidências, com hipóteses, fatos a favor e contra e confiança. Defeito confirmado e decisões de garantia são sempre humanos.',
    input_schema: obj(
      {
        categoria: { type: 'string', enum: [...DIAGNOSIS_CATEGORIES] },
        resumo: { type: 'string' },
        hipoteses: {
          type: 'array',
          items: obj(
            {
              hipotese: { type: 'string' },
              favor: { type: 'array', items: { type: 'string' } },
              contra: { type: 'array', items: { type: 'string' } },
              confianca: { type: 'string', enum: ['baixa', 'media', 'alta'] },
            },
            ['hipotese', 'favor', 'contra', 'confianca'],
          ),
        },
        proximo_passo: { type: 'string' },
      },
      ['categoria', 'resumo', 'hipoteses', 'proximo_passo'],
    ),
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
