import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/lib/org';
import type { ChecklistDefinition } from '@/features/checklists/model';

/** Execuções de checklist do protocolo, com a definição congelada da versão e os resultados. */
export function useTicketRuns(ticketId: string | null | undefined) {
  return useQuery({
    queryKey: ['ticket-runs', ticketId],
    enabled: Boolean(ticketId),
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('checklist_runs')
        .select(
          'id, status, current_item_code, facts, outcome, resolution, started_by_kind, started_at, finished_at, parent_run_id, checklist_versions(version, definition), checklist_results(id, item_code, result, measured_value, unit, observation, executor_kind, action, next_item_code, recorded_at, executor:profiles(full_name))',
        )
        .eq('ticket_id', ticketId!)
        .order('started_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...r,
        definition: r.checklist_versions?.definition as unknown as ChecklistDefinition,
        version: r.checklist_versions?.version ?? 0,
        facts: (r.facts ?? {}) as Record<string, unknown>,
        checklist_results: [...(r.checklist_results ?? [])].sort((a, b) => a.id - b.id),
      }));
    },
  });
}
export type TicketRun = NonNullable<ReturnType<typeof useTicketRuns>['data']>[number];

export function useApprovedChecklists() {
  return useQuery({
    queryKey: ['approved-checklists'],
    queryFn: async () => {
      const { data, error } = await db()
        .from('checklist_versions')
        .select('version, checklist_templates(code, name)')
        .eq('status', 'aprovado');
      if (error) throw error;
      return (data ?? [])
        .map((v) => ({
          code: v.checklist_templates?.code ?? '',
          name: v.checklist_templates?.name ?? '',
          version: v.version,
        }))
        .sort((a, b) => a.code.localeCompare(b.code));
    },
  });
}

export function useEvidenceRequests(ticketId: string | null | undefined) {
  return useQuery({
    queryKey: ['evidence-requests', ticketId],
    enabled: Boolean(ticketId),
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('evidence_requests')
        .select(
          'id, evidence_type, reason, status, item_code, requested_by_kind, created_at, closed_at, evidence_types(name)',
        )
        .eq('ticket_id', ticketId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Anexos com a análise mais recente (IA ou pessoa). */
export function useEvidenceAnalyses(ticketId: string | null | undefined) {
  return useQuery({
    queryKey: ['evidence-analyses', ticketId],
    enabled: Boolean(ticketId),
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('attachments')
        .select(
          'id, file_name, mime_type, evidence_type, analysis_status, analysis_error, contains_sensitive, visibility, source, created_at, evidence_reviews(id, reviewer_kind, legibility, detected_type, extracted_fields, uncertainties, visible_risks, contains_credential, matches_registry, confidence, request_more, confirmed, created_at, reviewer:profiles(full_name))',
        )
        .eq('ticket_id', ticketId!)
        .eq('upload_status', 'enviado')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((a) => ({
        ...a,
        reviews: [...(a.evidence_reviews ?? [])].sort((x, y) =>
          y.created_at.localeCompare(x.created_at),
        ),
      }));
    },
  });
}

export function useDiagnoses(ticketId: string | null | undefined) {
  return useQuery({
    queryKey: ['diagnoses', ticketId],
    enabled: Boolean(ticketId),
    queryFn: async () => {
      const { data, error } = await db()
        .from('diagnoses')
        .select(
          'id, revision, category, summary, hypotheses, next_step, author_kind, preliminary, created_at, author:profiles(full_name)',
        )
        .eq('ticket_id', ticketId!)
        .order('revision', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((d) => ({
        ...d,
        hypotheses: (d.hypotheses ?? []) as unknown as {
          hipotese: string;
          favor: string[];
          contra: string[];
          confianca: 'baixa' | 'media' | 'alta';
        }[],
      }));
    },
  });
}

export function useReports(ticketId: string) {
  return useQuery({
    queryKey: ['reports', ticketId],
    // Enquanto houver relatório pendente, confere com mais frequência
    refetchInterval: (q) =>
      (q.state.data ?? []).some((r) => r.status === 'pendente') ? 3000 : false,
    queryFn: async () => {
      const { data, error } = await db()
        .from('reports')
        .select('id, kind, version, status, storage_path, error, created_at, generated_at')
        .eq('ticket_id', ticketId)
        .order('version', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await db().rpc(name as never, args as never);
  if (error) throw error;
  return data;
}

export function useDiagnosticoActions(ticketId: string) {
  const qc = useQueryClient();
  const settle = () => {
    for (const k of [
      'ticket-runs',
      'evidence-requests',
      'evidence-analyses',
      'diagnoses',
      'reports',
      'ticket-events',
      'ticket',
    ])
      void qc.invalidateQueries({ queryKey: [k, ticketId] });
  };
  const useAction = <T>(fn: (v: T) => Promise<unknown>) =>
    useMutation({ mutationFn: fn, onSettled: settle });
  return {
    start: useAction((code: string) =>
      rpc('checklist_start', { p_ticket: ticketId, p_code: code }),
    ),
    record: useAction(
      (v: {
        run: string;
        item: string;
        result: string;
        value: number | null;
        observation: string;
        facts: Record<string, string>;
      }) =>
        rpc('checklist_record', {
          p_run: v.run,
          p_item: v.item,
          p_result: v.result,
          p_value: v.value,
          p_observation: v.observation,
          p_facts: v.facts,
        }),
    ),
    setFacts: useAction((v: { run: string; facts: Record<string, string> }) =>
      rpc('checklist_set_facts', { p_run: v.run, p_facts: v.facts }),
    ),
    resume: useAction((v: { run: string; reason: string }) =>
      rpc('checklist_resume', { p_run: v.run, p_reason: v.reason }),
    ),
    cancel: useAction((v: { run: string; reason: string }) =>
      rpc('checklist_cancel', { p_run: v.run, p_reason: v.reason }),
    ),
    requestEvidence: useAction((v: { type: string; reason: string }) =>
      rpc('evidence_request_create', { p_ticket: ticketId, p_type: v.type, p_reason: v.reason }),
    ),
    closeRequest: useAction((v: { id: string; attachment: string | null; cancel: boolean }) =>
      rpc('evidence_request_close', {
        p_request: v.id,
        p_attachment: v.attachment,
        p_cancel: v.cancel,
      }),
    ),
    confirmReview: useAction(
      (v: {
        attachment: string;
        legibility: string;
        type: string;
        fields: Record<string, string>;
        credential: boolean;
        note: string;
      }) =>
        rpc('evidence_review_confirm', {
          p_attachment: v.attachment,
          p_legibility: v.legibility,
          p_detected_type: v.type,
          p_fields: v.fields,
          p_contains_credential: v.credential,
          p_note: v.note,
        }),
    ),
    diagnose: useAction(
      (v: {
        category: string;
        summary: string;
        hypotheses: unknown[];
        next: string;
        preliminary: boolean;
      }) =>
        rpc('diagnosis_save', {
          p_ticket: ticketId,
          p_category: v.category,
          p_summary: v.summary,
          p_hypotheses: v.hypotheses,
          p_next: v.next,
          p_preliminary: v.preliminary,
        }),
    ),
    report: useAction(() => rpc('report_request', { p_ticket: ticketId })),
  };
}

export const DIAGNOSIS_CATEGORY: Record<string, string> = {
  configuracao: 'Configuração',
  rede_ocpp: 'Rede / OCPP',
  instalacao: 'Instalação',
  veiculo: 'Veículo',
  limitacao: 'Limitação do sistema',
  software: 'Software / firmware',
  suspeita_defeito: 'Suspeita de defeito',
  defeito_confirmado: 'Defeito confirmado',
  desgaste: 'Desgaste',
  dano_externo: 'Dano externo',
  risco: 'Risco',
  inconclusivo: 'Inconclusivo',
};

export const RUN_STATUS: Record<string, string> = {
  em_andamento: 'Em andamento',
  aguardando_evidencia: 'Aguardando evidência',
  aguardando_profissional: 'Aguardando profissional',
  aguardando_subchecklist: 'Aguardando outro checklist',
  encaminhado: 'Encaminhado à equipe',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export const ANALYSIS_STATUS: Record<string, string> = {
  nao_analisado: 'Não analisado',
  na_fila: 'Na fila de análise',
  analisado: 'Analisado',
  nao_configurado: 'Análise automática não configurada',
  nao_suportado: 'Requer avaliação humana',
  erro: 'Falha na análise',
};
