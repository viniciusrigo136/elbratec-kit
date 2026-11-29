import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db, useOrg } from '@/lib/org';

export const PROMPT_KEYS = [
  ['atendimento', 'Atendimento (WhatsApp e portal)'],
  ['classificador', 'Classificação'],
  ['assistente_tecnico', 'Assistente técnico'],
  ['resumo_conversa', 'Resumo de conversa'],
] as const;

export function useModelConfigs() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['ai-models', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('ai_model_configs')
        .select('id, purpose, provider, model, params, updated_at, editor:profiles(full_name)')
        .eq('organization_id', orgId)
        .eq('active', true)
        .order('purpose');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePromptVersions(key: string) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['ai-prompts', orgId, key],
    queryFn: async () => {
      const [v, e] = await Promise.all([
        db()
          .from('ai_prompt_versions')
          .select(
            'id, version, content, status, change_note, created_at, activated_at, author:profiles!ai_prompt_versions_created_by_fkey(full_name)',
          )
          .eq('organization_id', orgId)
          .eq('key', key)
          .order('version', { ascending: false }),
        db()
          .from('ai_eval_runs')
          .select('id, prompt_version, model, status, passed, failed, critical_failed, created_at')
          .eq('organization_id', orgId)
          .eq('prompt_key', key)
          .order('created_at', { ascending: false }),
      ]);
      if (v.error) throw v.error;
      if (e.error) throw e.error;
      const evals = e.data ?? [];
      return (v.data ?? []).map((row) => ({
        ...row,
        lastEval: evals.find((x) => x.prompt_version === row.version) ?? null,
      }));
    },
  });
}

export function useAiRuns() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['ai-runs', orgId],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('ai_runs')
        .select(
          'id, model, outcome, error, input_tokens, output_tokens, latency_ms, created_at, conversation_id',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAiMutations(key: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['ai-prompts', orgId, key] });
    void qc.invalidateQueries({ queryKey: ['ai-models', orgId] });
  };
  return {
    save: useMutation({
      mutationFn: async (v: { content: string; note: string }) => {
        const { data, error } = await db().rpc('ai_prompt_save', {
          p_org: orgId,
          p_key: key,
          p_content: v.content,
          p_note: v.note,
        });
        if (error) throw error;
        return data;
      },
      onSettled: invalidate,
    }),
    activate: useMutation({
      mutationFn: async (version: number) => {
        const { error } = await db().rpc('ai_prompt_activate', {
          p_org: orgId,
          p_key: key,
          p_version: version,
        });
        if (error) throw error;
      },
      onSettled: invalidate,
    }),
    setModel: useMutation({
      mutationFn: async (v: {
        purpose: string;
        model: string;
        params: Record<string, unknown>;
      }) => {
        const { error } = await db().rpc('ai_model_config_set', {
          p_org: orgId,
          p_purpose: v.purpose,
          p_model: v.model,
          p_params: v.params as never,
        });
        if (error) throw error;
      },
      onSettled: invalidate,
    }),
  };
}
