/** Modelo da definição de checklist (mesmo formato validado pelo banco em private.checklist_validate). */
export const CHECKLIST_RESULTS = [
  'aprovado',
  'reprovado',
  'pendente',
  'nao_realizado',
  'nao_aplicavel',
  'evidencia_insuficiente',
  'inseguro',
] as const;
export type ChecklistResultCode = (typeof CHECKLIST_RESULTS)[number];

export const EXECUTORS = ['cliente', 'tecnico', 'tecnico_especializado', 'ti'] as const;
export const EXECUTOR_LABEL: Record<string, string> = {
  cliente: 'Cliente',
  tecnico: 'Técnico',
  tecnico_especializado: 'Técnico especializado',
  ti: 'TI do cliente',
};

export interface Rule {
  when?: Record<string, unknown>;
  action:
    | 'goto'
    | 'request_evidence'
    | 'escalate'
    | 'escalate_critical'
    | 'offer_professional'
    | 'complete'
    | 'start_checklist';
  goto?: string;
  evidence?: string;
  checklist?: string;
  outcome?: 'resolvido' | 'nao_resolvido';
  resolution?: string;
  reason?: string;
}

export interface ChecklistItem {
  code: string;
  title: string;
  objective?: string | null;
  instruction_by_audience?: { cliente?: string | null; tecnico?: string | null };
  authorized_executor: string[];
  instruments?: string[];
  preconditions?: {
    type: 'wait_after_fact';
    fact: string;
    param: string;
    for_results?: string[];
  }[];
  required_evidence?: { type: string; min: number }[];
  measurement?: {
    quantity: string;
    unit: string;
    limits: { min: number | null; max: number | null; source: string };
  } | null;
  doc_ref?: { document_version_id: string | null; page: number | null; note?: string | null };
  expected_result?: string | null;
  advance_rules?: Rule[];
}

export interface ChecklistDefinition {
  code?: string;
  version?: number;
  title?: string;
  start?: string;
  parameters?: Record<string, { value: number; unit?: string; status?: string }>;
  items: ChecklistItem[];
}

export const RESULT_LABEL: Record<string, string> = {
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  pendente: 'Pendente',
  nao_realizado: 'Não realizado',
  nao_aplicavel: 'Não aplicável',
  evidencia_insuficiente: 'Evidência insuficiente',
  inseguro: 'Inseguro',
};

const ACTION_LABEL: Record<Rule['action'], string> = {
  goto: 'vai para',
  request_evidence: 'pede evidência',
  escalate: 'encaminha para a equipe',
  escalate_critical: 'para tudo e escala como risco',
  offer_professional: 'oferece análise profissional',
  complete: 'conclui',
  start_checklist: 'inicia o checklist',
};

/** Regra em português, para quem revisa o checklist sem ler JSON. */
export function describeRule(r: Rule): string {
  const cond: string[] = [];
  const w = r.when ?? {};
  if (w.result) {
    const list = Array.isArray(w.result) ? (w.result as string[]) : [String(w.result)];
    cond.push(`resultado ${list.map((x) => RESULT_LABEL[x] ?? x).join(' ou ')}`);
  }
  if (w.facts)
    cond.push(
      Object.entries(w.facts as Record<string, unknown>)
        .map(([k, v]) => `${k} = ${String(v)}`)
        .join(' e '),
    );
  if (w.item_result)
    cond.push(
      Object.entries(w.item_result as Record<string, string>)
        .map(([k, v]) => (v === '*' ? `${k} já executado` : `${k} ${RESULT_LABEL[v] ?? v}`))
        .join(' e '),
    );
  if (w.attempts_gte_param) cond.push(`tentativas ≥ ${String(w.attempts_gte_param)}`);
  if (w.actor_kind)
    cond.push(`registrado por ${w.actor_kind === 'human' ? 'equipe' : String(w.actor_kind)}`);
  if (w.risk) cond.push('risco relatado');
  const target =
    r.action === 'goto'
      ? ` ${r.goto}`
      : r.action === 'request_evidence'
        ? ` (${r.evidence})`
        : r.action === 'start_checklist'
          ? ` ${r.checklist}`
          : r.action === 'complete'
            ? ` (${r.outcome === 'resolvido' ? 'resolvido' : 'não resolvido'})`
            : '';
  return `${cond.length ? `Se ${cond.join(', ')}` : 'Sempre'}: ${ACTION_LABEL[r.action]}${target}`;
}
