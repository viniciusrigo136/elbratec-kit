import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Page, PageHeader, Panel, Loading, ErrorState, tableClass } from '@/components/ui/Page';
import { db, useOrg } from '@/lib/org';
import { cn } from '@/lib/cn';
import { ISSUES } from './AvaliacoesPage';

interface Metrics {
  respostas_ia: number;
  avaliadas: number;
  corretas: number;
  parcialmente_corretas: number;
  incorretas: number;
  conversas_com_ia: number;
  transferidas_para_humano: number;
  protocolos_resolvidos_com_ia: number;
  resolvidos_sem_humano: number;
  sugestoes: number;
  sugestoes_aceitas: number;
  sugestoes_editadas: number;
  sugestoes_rejeitadas: number;
  melhorias_pendentes: number;
  problemas_por_tipo: { problema: string; n: number }[];
  problemas_recorrentes: { setor: string; categoria: string; n: number }[];
  passos_que_mais_falham: { checklist: string; item: string; n: number }[];
  assuntos_sem_conhecimento: { consulta: string; n: number }[];
}

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—');

/** Bloco de número: rótulo, valor e a base do cálculo (sem cor carregando significado). */
function Stat({ label, value, base }: { label: string; value: string; base: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-panel border border-line p-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="tabular text-3xl font-semibold">{value}</span>
      <span className="text-xs text-muted">{base}</span>
    </div>
  );
}

function Ranked<T extends Record<string, unknown>>({
  title,
  rows,
  cols,
  empty,
}: {
  title: string;
  rows: T[];
  cols: [keyof T, string][];
  empty: string;
}) {
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <table className={tableClass}>
          <thead>
            <tr>
              {cols.map(([, l]) => (
                <th key={l}>{l}</th>
              ))}
              <th className="text-right">Ocorrências</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {cols.map(([k]) => (
                  <td key={String(k)}>{String(r[k] ?? '—')}</td>
                ))}
                <td className="tabular text-right">{String(r.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

export function QualidadePage() {
  const { orgId } = useOrg();
  const [days, setDays] = useState(30);
  const metrics = useQuery({
    queryKey: ['ai-quality', orgId, days],
    queryFn: async () => {
      const to = new Date();
      const from = new Date(to.getTime() - days * 86_400_000);
      const { data, error } = await db().rpc('ai_quality_metrics', {
        p_org: orgId,
        p_from: from.toISOString(),
        p_to: to.toISOString(),
      });
      if (error) throw error;
      return data as unknown as Metrics;
    },
  });
  const m = metrics.data;
  const decided = m ? m.sugestoes_aceitas + m.sugestoes_rejeitadas : 0;
  return (
    <Page>
      <Link
        to="/configuracoes/ia"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Configurações da IA
      </Link>
      <PageHeader
        title="Qualidade da IA"
        description="Indicadores calculados no banco a partir das respostas, avaliações humanas, transferências e sugestões. As taxas de acerto contam só as respostas avaliadas."
        actions={
          <div role="radiogroup" aria-label="Período" className="flex gap-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                role="radio"
                aria-checked={days === d}
                onClick={() => setDays(d)}
                className={cn(
                  'h-9 rounded-control px-3 text-sm',
                  days === d
                    ? 'bg-ink text-surface'
                    : 'border border-line text-muted hover:bg-sunken',
                )}
              >
                {d} dias
              </button>
            ))}
          </div>
        }
      />
      {metrics.isLoading ? <Loading /> : null}
      {metrics.error ? (
        <ErrorState error={metrics.error} onRetry={() => metrics.refetch()} />
      ) : null}
      {m ? (
        <div className="mt-6 flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Stat
              label="Respostas corretas"
              value={pct(m.corretas, m.avaliadas)}
              base={`${m.corretas} de ${m.avaliadas} avaliadas (${m.respostas_ia} respostas da IA)`}
            />
            <Stat
              label="Respostas incorretas"
              value={pct(m.incorretas, m.avaliadas)}
              base={`${m.incorretas} de ${m.avaliadas} avaliadas; ${m.parcialmente_corretas} parcialmente corretas`}
            />
            <Stat
              label="Resolução autônoma"
              value={pct(m.resolvidos_sem_humano, m.protocolos_resolvidos_com_ia)}
              base={`${m.resolvidos_sem_humano} de ${m.protocolos_resolvidos_com_ia} protocolos resolvidos com participação da IA, sem mensagem humana`}
            />
            <Stat
              label="Transferência para humanos"
              value={pct(m.transferidas_para_humano, m.conversas_com_ia)}
              base={`${m.transferidas_para_humano} de ${m.conversas_com_ia} conversas atendidas pela IA`}
            />
            <Stat
              label="Sugestões aceitas"
              value={pct(m.sugestoes_aceitas, decided)}
              base={`${m.sugestoes_aceitas} de ${decided} decididas (${m.sugestoes_editadas} com edição)`}
            />
            <Stat
              label="Sugestões rejeitadas"
              value={pct(m.sugestoes_rejeitadas, decided)}
              base={`${m.sugestoes_rejeitadas} de ${decided}; ${m.sugestoes} geradas no período`}
            />
          </div>
          {m.avaliadas === 0 ? (
            <p role="note" className="rounded-control bg-sunken px-3 py-2 text-sm">
              Ainda não há respostas avaliadas no período: as taxas de acerto aparecem depois das
              primeiras avaliações em{' '}
              <Link
                to="/configuracoes/ia/avaliacoes"
                className="font-semibold text-brand underline-offset-4 hover:underline"
              >
                Avaliação das respostas
              </Link>
              .
            </p>
          ) : null}
          <p className="text-sm text-muted">
            Melhorias aguardando aprovação:{' '}
            <strong className="text-ink">{m.melhorias_pendentes}</strong>
          </p>
          <div className="grid gap-6 xl:grid-cols-2">
            <Ranked
              title="Assuntos sem conhecimento suficiente"
              rows={m.assuntos_sem_conhecimento}
              cols={[['consulta', 'Busca da IA sem fonte aprovada']]}
              empty="Nenhuma busca sem resultado no período."
            />
            <Ranked
              title="Problemas nas respostas"
              rows={m.problemas_por_tipo.map((p) => ({
                ...p,
                problema: ISSUES[p.problema] ?? p.problema,
              }))}
              cols={[['problema', 'Problema apontado na avaliação']]}
              empty="Nenhum problema apontado."
            />
            <Ranked
              title="Problemas técnicos recorrentes"
              rows={m.problemas_recorrentes}
              cols={[
                ['setor', 'Setor'],
                ['categoria', 'Categoria do diagnóstico'],
              ]}
              empty="Nenhuma combinação com 2 ou mais protocolos."
            />
            <Ranked
              title="Passos de checklist que mais falham"
              rows={m.passos_que_mais_falham}
              cols={[
                ['checklist', 'Checklist'],
                ['item', 'Passo'],
              ]}
              empty="Nenhum passo reprovado no período."
            />
          </div>
        </div>
      ) : null}
    </Page>
  );
}
