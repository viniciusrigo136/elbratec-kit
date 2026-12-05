import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Page, PageHeader, Loading, ErrorState, Panel, tableClass } from '@/components/ui/Page';
import { SelectField } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';

interface Rate {
  valor: number;
  base: number;
}
interface Rank {
  chave: string;
  n: number;
}
interface Indicators {
  abertos: number;
  encerrados: number;
  resolvidos_ia: Rate;
  transferencia: Rate;
  decisao_mesmo_dia: Rate;
  primeira_resposta_min: {
    p50: number | null;
    p90: number | null;
    p50_util: number | null;
    base: number;
    sem_resposta: number;
  };
  ate_parecer_h: { p50: number | null; p50_util: number | null; base: number };
  ate_resolucao_h: { p50: number | null; p50_util: number | null; base: number };
  csat: { media: number | null; respostas: number; base: number };
  recorrencia: { modelo: Rank[]; lote: Rank[]; firmware: Rank[]; uf: Rank[] };
  manutencao: { em_dia: number; atrasadas: number; realizadas: number; falhas_pos: number };
  pecas_mais_trocadas: { peca: string; modelo: string; lote: string | null; n: number }[];
}

const pct = (r: Rate) => (r.base ? `${Math.round((r.valor / r.base) * 100)}%` : '—');
const num = (v: number | null | undefined, suffix: string) =>
  v == null ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${suffix}`;

function Stat({ label, value, base }: { label: string; value: string | number; base: string }) {
  return (
    <div className="rounded-panel border border-line p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted">{base}</p>
    </div>
  );
}

function RankTable({ title, rows, label }: { title: string; rows: Rank[]; label: string }) {
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Sem dados no período.</p>
      ) : (
        <table className={tableClass}>
          <thead>
            <tr>
              <th>{label}</th>
              <th className="text-right">Protocolos</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.chave}>
                <td>{r.chave}</td>
                <td className="tabular text-right">{r.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/** Indicadores (GARANTIAS_E_SLA.md §6) calculados no banco; cada taxa mostra a base. */
export function RelatoriosPage() {
  const { orgId } = useOrg();
  const [days, setDays] = useState('30');
  const ind = useQuery({
    queryKey: ['indicators', orgId, days],
    queryFn: async () => {
      const to = new Date();
      const from = new Date(to.getTime() - Number(days) * 86_400_000);
      const { data, error } = await db().rpc('indicators', {
        p_org: orgId,
        p_from: from.toISOString(),
        p_to: new Date(to.getTime() + 60_000).toISOString(),
      });
      if (error) throw error;
      return data as unknown as Indicators;
    },
  });
  const d = ind.data;

  return (
    <Page>
      <PageHeader
        title="Relatórios"
        description="Indicadores calculados no banco a partir dos registros. Cada taxa mostra quantos casos entram na conta."
        actions={
          <SelectField
            label="Período"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            wrapperClassName="min-w-40"
          >
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
            <option value="365">Últimos 12 meses</option>
          </SelectField>
        }
      />
      {ind.isLoading ? <Loading /> : null}
      {ind.error ? <ErrorState error={ind.error} onRetry={() => ind.refetch()} /> : null}
      {d ? (
        <>
          <section aria-label="Atendimento" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Protocolos abertos"
              value={d.abertos}
              base={`${d.encerrados} encerrados no período`}
            />
            <Stat
              label="Resolvidos pela IA"
              value={pct(d.resolvidos_ia)}
              base={`${d.resolvidos_ia.valor} de ${d.resolvidos_ia.base} encerrados, com confirmação do cliente`}
            />
            <Stat
              label="Transferência para pessoas"
              value={pct(d.transferencia)}
              base={`${d.transferencia.valor} de ${d.transferencia.base} abertos`}
            />
            <Stat
              label="Decisão no mesmo dia útil"
              value={pct(d.decisao_mesmo_dia)}
              base={`${d.decisao_mesmo_dia.valor} de ${d.decisao_mesmo_dia.base} marcos`}
            />
            <Stat
              label="Primeira resposta (mediana)"
              value={num(d.primeira_resposta_min.p50, 'min')}
              base={`p90 ${num(d.primeira_resposta_min.p90, 'min')} · ${d.primeira_resposta_min.base} protocolos${d.primeira_resposta_min.sem_resposta ? `, ${d.primeira_resposta_min.sem_resposta} sem resposta` : ''}`}
            />
            <Stat
              label="Até o parecer (mediana)"
              value={num(d.ate_parecer_h.p50, 'h')}
              base={`${num(d.ate_parecer_h.p50_util, 'h úteis')} · ${d.ate_parecer_h.base} pareceres`}
            />
            <Stat
              label="Até a resolução (mediana)"
              value={num(d.ate_resolucao_h.p50, 'h')}
              base={`${num(d.ate_resolucao_h.p50_util, 'h úteis')} · ${d.ate_resolucao_h.base} encerrados`}
            />
            <Stat
              label="CSAT (1 a 5)"
              value={d.csat.media == null ? '—' : Number(d.csat.media).toLocaleString('pt-BR')}
              base={`${d.csat.respostas} respostas de ${d.csat.base} encerrados`}
            />
          </section>

          <section aria-label="Manutenção" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Manutenções em dia" value={d.manutencao.em_dia} base="previstas, hoje" />
            <Stat label="Manutenções atrasadas" value={d.manutencao.atrasadas} base="hoje" />
            <Stat
              label="Manutenções realizadas"
              value={d.manutencao.realizadas}
              base="no período"
            />
            <Stat
              label="Falhas pós-manutenção"
              value={d.manutencao.falhas_pos}
              base={`chamado em até 30 dias, de ${d.manutencao.realizadas} realizadas`}
            />
          </section>

          <h2 className="text-lg font-semibold">Recorrência (suporte, garantia e RMA)</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <RankTable title="Por modelo" rows={d.recorrencia.modelo} label="Modelo" />
            <RankTable title="Por lote" rows={d.recorrencia.lote} label="Lote" />
            <RankTable title="Por firmware" rows={d.recorrencia.firmware} label="Firmware" />
            <RankTable title="Por região" rows={d.recorrencia.uf} label="UF" />
          </div>

          <Panel title="Peças mais trocadas">
            {d.pecas_mais_trocadas.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma troca no período.</p>
            ) : (
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th>Peça</th>
                    <th>Modelo</th>
                    <th>Lote do equipamento</th>
                    <th className="text-right">Trocas</th>
                  </tr>
                </thead>
                <tbody>
                  {d.pecas_mais_trocadas.map((p) => (
                    <tr key={`${p.peca}-${p.modelo}-${p.lote}`}>
                      <td>{p.peca}</td>
                      <td>{p.modelo}</td>
                      <td>{p.lote ?? '—'}</td>
                      <td className="tabular text-right">{p.n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </>
      ) : null}
    </Page>
  );
}
