import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Panel, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const QUEUE_LABEL: Record<string, string> = {
  inbound: 'Mensagens recebidas (webhook)',
  ai_inbound: 'Turnos da IA',
  ai_suggest: 'Sugestões ao atendente',
  docs_ingest: 'Ingestão de documentos',
  file_scan: 'Antivírus',
  media_process: 'Análise de imagens',
  reports: 'Relatórios em PDF',
  decision_draft: 'Rascunho de comunicação',
};

/** Saúde das filas do worker (runbook "reprocessar DLQ"): só contagens; reprocessar exige MFA e fica registrado. */
export function QueueHealth() {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const health = useQuery({
    queryKey: ['queue-health', orgId],
    enabled: can('integration.manage'),
    refetchInterval: 30_000,
    queryFn: async () => {
      const [q, hb] = await Promise.all([
        db().rpc('ops_queue_health', { p_org: orgId }),
        db().rpc('ops_worker_heartbeat', { p_org: orgId }),
      ]);
      if (q.error) throw q.error;
      if (hb.error) throw hb.error;
      return { queues: q.data ?? [], heartbeat: hb.data as string | null };
    },
  });
  const requeue = useMutation({
    mutationFn: async (queue: string) => {
      const { error } = await db().rpc('ops_dlq_requeue', {
        p_org: orgId,
        p_queue: queue,
        p_limit: 50,
      });
      if (error) throw error;
    },
    onError: setError,
    onSettled: () => qc.invalidateQueries({ queryKey: ['queue-health', orgId] }),
  });
  if (!can('integration.manage')) return null;
  const hb = health.data?.heartbeat ? new Date(health.data.heartbeat) : null;
  const stale = !hb || Date.now() - hb.getTime() > 15 * 60_000;

  return (
    <Panel title="Filas do worker">
      <p className={cn('mb-3 text-sm', stale ? 'font-semibold text-critical' : 'text-muted')}>
        {hb
          ? `Último sinal do worker: ${formatDateTime(hb.toISOString())}`
          : 'O worker ainda não deu sinal.'}
        {stale
          ? ' — sem sinal há mais de 15 minutos: verifique o serviço (runbook de incidente).'
          : ''}
      </p>
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Fila</th>
              <th className="text-right">Na fila</th>
              <th className="text-right">Mais antiga</th>
              <th className="text-right">Com falha (DLQ)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {health.data?.queues.map((q) => (
              <tr key={q.queue}>
                <td>{QUEUE_LABEL[q.queue] ?? q.queue}</td>
                <td className="tabular text-right">{q.pending}</td>
                <td
                  className={cn(
                    'tabular text-right',
                    (q.oldest_seconds ?? 0) > 120 && 'font-semibold text-critical',
                  )}
                >
                  {q.oldest_seconds == null
                    ? '—'
                    : q.oldest_seconds < 120
                      ? `${q.oldest_seconds} s`
                      : `${Math.round(q.oldest_seconds / 60)} min`}
                </td>
                <td
                  className={cn('tabular text-right', q.dead > 0 && 'font-semibold text-attention')}
                >
                  {q.dead}
                </td>
                <td className="text-right">
                  {q.dead > 0 ? (
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={requeue.isPending}
                      onClick={() => requeue.mutate(q.queue)}
                    >
                      Reprocessar
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        Reprocessar devolve até 50 itens à fila original, exige MFA e fica nos eventos de segurança.
        Corrija a causa antes (veja o erro no runbook "Reprocessar DLQ").
      </p>
      <FormError error={error} />
    </Panel>
  );
}
