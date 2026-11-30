import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Lightbulb, RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { db } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/cn';

export interface SuggestionContent {
  resposta_sugerida?: string;
  proximas_perguntas?: string[];
  testes_sugeridos?: { teste: string; somente_tecnico: boolean }[];
  possiveis_solucoes?: string[];
  documentos?: { titulo: string; pagina: number | null }[];
  fotos_necessarias?: string[];
  interpretacao_evidencias?: string;
  pendencias?: string[];
  prioridade?: { nivel: string; motivo: string };
  diagnostico_preliminar?: { categoria: string; resumo: string; confianca: string };
  encaminhamento?: { setor: string | null; motivo: string };
}

/** Sugestão mais recente da conversa; enquanto gera, confere a cada 3 s. */
export function useLatestSuggestion(conversationId: string | undefined) {
  return useQuery({
    queryKey: ['ai-suggestion', conversationId],
    enabled: Boolean(conversationId),
    refetchInterval: (q) => (q.state.data?.status === 'gerando' ? 3000 : 20_000),
    queryFn: async () => {
      const { data, error } = await db()
        .from('ai_suggestions')
        .select('id, status, content, alerts, error, created_at, ready_at')
        .eq('conversation_id', conversationId!)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data ? { ...data, content: (data.content ?? {}) as SuggestionContent } : null;
    },
  });
}

export function useSuggestionActions(conversationId: string | undefined) {
  const qc = useQueryClient();
  const settle = () => qc.invalidateQueries({ queryKey: ['ai-suggestion', conversationId] });
  return {
    request: useMutation({
      mutationFn: async () => {
        const { error } = await db().rpc('ai_suggestion_request', {
          p_conversation: conversationId!,
        });
        if (error) throw error;
      },
      onSettled: settle,
    }),
    decide: useMutation({
      mutationFn: async (v: {
        id: string;
        action: 'usar' | 'rejeitar';
        finalText?: string;
        reason?: string;
      }) => {
        const { data, error } = await db().rpc('ai_suggestion_decide', {
          p_suggestion: v.id,
          p_action: v.action,
          p_final_text: v.finalText,
          p_reason: v.reason,
        });
        if (error) throw error;
        return data;
      },
      onSettled: settle,
    }),
  };
}

const PRIORITY: Record<string, string> = {
  baixa: 'Baixa',
  normal: 'Normal',
  alta: 'Alta',
  critica: 'Crítica',
};
const CONFIDENCE: Record<string, string> = { baixa: 'baixa', media: 'média', alta: 'alta' };

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-muted">{title}</p>
      <ul className="list-disc pl-5">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Sugestões internas da IA para o atendente: nada é enviado ao cliente sem a pessoa usar e enviar.
 * Usar → coloca no campo de resposta para editar; Rejeitar → registra o motivo; Nova sugestão → pede outra.
 */
export function SuggestionPanel({
  conversationId,
  onUse,
  canReply,
}: {
  conversationId: string;
  onUse: (suggestionId: string, text: string) => void;
  canReply: boolean;
}) {
  const suggestion = useLatestSuggestion(conversationId);
  const actions = useSuggestionActions(conversationId);
  const [expanded, setExpanded] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const s = suggestion.data;
  const c = s?.content ?? {};

  return (
    <aside
      aria-label="Sugestões da IA para o atendente"
      className="border-t border-line bg-surface px-4 py-3 text-sm lg:px-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Lightbulb aria-hidden="true" className="size-4 text-brand" />
        <p className="text-xs font-semibold text-muted">Sugestão da IA, visível só para a equipe</p>
        <Button
          size="sm"
          variant="quiet"
          className="ml-auto"
          disabled={actions.request.isPending || s?.status === 'gerando'}
          onClick={() => actions.request.mutate()}
        >
          <RefreshCw aria-hidden="true" className="size-4" /> Nova sugestão
        </Button>
      </div>
      {!s ? <p className="mt-1 text-muted">Nenhuma sugestão ainda. Peça uma nova.</p> : null}
      {s?.status === 'gerando' ? (
        <p role="status" className="mt-1 text-muted">
          Preparando sugestão…
        </p>
      ) : null}
      {s?.status === 'nao_configurado' ? (
        <p className="mt-1 text-muted">
          Sugestões indisponíveis: {s.error ?? 'IA não configurada'}.
        </p>
      ) : null}
      {s?.status === 'erro' ? (
        <p className="mt-1 text-critical">Não foi possível gerar a sugestão: {s.error}</p>
      ) : null}
      {s && ['usada', 'editada', 'rejeitada', 'substituida'].includes(s.status) ? (
        <p className="mt-1 text-muted">
          Última sugestão{' '}
          {s.status === 'rejeitada'
            ? 'rejeitada'
            : s.status === 'substituida'
              ? 'substituída'
              : 'usada'}
          . Peça uma nova quando precisar.
        </p>
      ) : null}
      {s?.status === 'pronta' ? (
        <div className="mt-2 flex flex-col gap-2">
          {s.alerts?.length ? (
            <p
              role="note"
              className="flex items-start gap-1.5 rounded-control bg-attention-tint px-2 py-1 text-xs"
            >
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-attention"
              />{' '}
              Revise antes de usar: {s.alerts.join('; ')}
            </p>
          ) : null}
          {c.resposta_sugerida ? (
            <p className="whitespace-pre-wrap rounded-control bg-brand-tint px-3 py-2">
              {c.resposta_sugerida}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!canReply || !c.resposta_sugerida}
              title={!canReply ? 'Assuma a conversa para responder' : undefined}
              onClick={() => onUse(s.id, c.resposta_sugerida ?? '')}
            >
              Usar e editar
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setRejecting(true)}>
              Rejeitar
            </Button>
            <Button
              size="sm"
              variant="quiet"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? (
                <ChevronUp aria-hidden="true" className="size-4" />
              ) : (
                <ChevronDown aria-hidden="true" className="size-4" />
              )}
              Detalhes técnicos
            </Button>
          </div>
          {expanded ? (
            <div className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-2">
              <List title="Próximas perguntas" items={c.proximas_perguntas} />
              <List
                title="Testes sugeridos"
                items={c.testes_sugeridos?.map((t) =>
                  t.somente_tecnico ? `${t.teste} (somente técnico)` : t.teste,
                )}
              />
              <List title="Possíveis soluções" items={c.possiveis_solucoes} />
              <List title="Fotos necessárias" items={c.fotos_necessarias} />
              <List
                title="Documentos relacionados"
                items={c.documentos?.map((d) =>
                  d.pagina ? `${d.titulo}, p. ${d.pagina}` : d.titulo,
                )}
              />
              <List title="Informações pendentes" items={c.pendencias} />
              {c.interpretacao_evidencias ? (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-muted">Interpretação das evidências</p>
                  <p>{c.interpretacao_evidencias}</p>
                </div>
              ) : null}
              {c.prioridade ? (
                <div>
                  <p className="text-xs font-semibold text-muted">Prioridade sugerida</p>
                  <p
                    className={cn(
                      c.prioridade.nivel === 'critica' && 'font-semibold text-critical',
                    )}
                  >
                    {PRIORITY[c.prioridade.nivel] ?? c.prioridade.nivel} — {c.prioridade.motivo}
                  </p>
                </div>
              ) : null}
              {c.diagnostico_preliminar ? (
                <div>
                  <p className="text-xs font-semibold text-muted">Diagnóstico preliminar</p>
                  <p>
                    {c.diagnostico_preliminar.resumo}{' '}
                    <span className="text-muted">
                      (confiança{' '}
                      {CONFIDENCE[c.diagnostico_preliminar.confianca] ??
                        c.diagnostico_preliminar.confianca}
                      )
                    </span>
                  </p>
                </div>
              ) : null}
              {c.encaminhamento?.setor ? (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-muted">
                    Encaminhamento técnico sugerido
                  </p>
                  <p>
                    {c.encaminhamento.setor}: {c.encaminhamento.motivo}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {actions.request.error || actions.decide.error ? (
        <p role="alert" className="mt-1 text-critical">
          {errorMessage(actions.request.error ?? actions.decide.error)}
        </p>
      ) : null}
      {rejecting && s ? (
        <ReasonDialog
          title="Rejeitar a sugestão"
          description="O motivo ajuda a melhorar as próximas sugestões."
          label="Por que não serve?"
          confirmLabel="Rejeitar"
          onConfirm={(reason) =>
            actions.decide.mutateAsync({ id: s.id, action: 'rejeitar', reason })
          }
          onClose={() => setRejecting(false)}
        />
      ) : null}
    </aside>
  );
}
