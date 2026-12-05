import { useState, type FormEvent } from 'react';
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  FileDown,
  ShieldAlert,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { Panel, FormError, Loading } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { db, useOrg } from '@/lib/org';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { CHECKLIST_RESULTS, EXECUTOR_LABEL, RESULT_LABEL } from '@/features/checklists/model';
import { useEvidenceTypes } from '@/features/checklists/queries';
import {
  ANALYSIS_STATUS,
  DIAGNOSIS_CATEGORY,
  RUN_STATUS,
  useApprovedChecklists,
  useDiagnoses,
  useDiagnosticoActions,
  useEvidenceAnalyses,
  useEvidenceRequests,
  useReports,
  useTicketRuns,
  type TicketRun,
} from './queries';

const ICON: Record<string, { icon: typeof CircleCheck; className: string }> = {
  aprovado: { icon: CircleCheck, className: 'text-brand' },
  reprovado: { icon: CircleX, className: 'text-critical' },
  inseguro: { icon: ShieldAlert, className: 'text-critical' },
  evidencia_insuficiente: { icon: TriangleAlert, className: 'text-attention' },
  pendente: { icon: CircleDashed, className: 'text-attention' },
  nao_realizado: { icon: CircleMinus, className: 'text-muted' },
  nao_aplicavel: { icon: CircleMinus, className: 'text-faint' },
};

/** Diagnóstico do protocolo: checklists, evidências, diagnóstico e relatório de triagem. */
export function TicketDiagnostico({ ticketId, open }: { ticketId: string; open: boolean }) {
  return (
    <>
      <ChecklistsPanel ticketId={ticketId} open={open} />
      <EvidencePanel ticketId={ticketId} open={open} />
      <DiagnosisPanel ticketId={ticketId} />
      <ReportsPanel ticketId={ticketId} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------
function ChecklistsPanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const runs = useTicketRuns(ticketId);
  const approved = useApprovedChecklists();
  const actions = useDiagnosticoActions(ticketId);
  const [code, setCode] = useState('');
  const [error, setError] = useState<unknown>(null);

  return (
    <Panel title="Checklists">
      {open && can('checklist.run') ? (
        <form
          className="mb-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            actions.start.mutateAsync(code).catch(setError);
          }}
        >
          <SelectField
            label="Iniciar checklist aprovado"
            wrapperClassName="min-w-60 flex-1"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          >
            <option value="" disabled>
              {approved.data?.length ? 'Escolha' : 'Nenhum checklist aprovado'}
            </option>
            {(approved.data ?? []).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name} (v{c.version})
              </option>
            ))}
          </SelectField>
          <Button variant="secondary" type="submit" disabled={!code || actions.start.isPending}>
            Iniciar
          </Button>
          <FormError error={error} />
        </form>
      ) : null}
      {runs.isLoading ? <Loading /> : null}
      {runs.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum checklist executado neste protocolo.</p>
      ) : null}
      <ul className="flex flex-col gap-4">
        {(runs.data ?? []).map((r) => (
          <RunCard key={r.id} run={r} ticketId={ticketId} />
        ))}
      </ul>
    </Panel>
  );
}

function RunCard({ run, ticketId }: { run: TicketRun; ticketId: string }) {
  const { can } = useOrg();
  const actions = useDiagnosticoActions(ticketId);
  const [dialog, setDialog] = useState<'resume' | 'cancel' | null>(null);
  const item = run.definition?.items.find((i) => i.code === run.current_item_code);
  const active = ['em_andamento', 'aguardando_evidencia'].includes(run.status);
  const waitParam = item?.preconditions?.find((p) => p.type === 'wait_after_fact');
  const restartedAt = waitParam ? (run.facts[waitParam.fact] as string | undefined) : undefined;

  return (
    <li className="rounded-panel border border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="tabular text-sm font-semibold">
          {run.definition?.code} v{run.version}
        </span>
        <span className="text-sm text-muted">{run.definition?.title}</span>
        <span
          className={cn(
            'ml-auto rounded-[4px] border px-1.5 text-xs',
            run.status === 'concluido'
              ? 'border-brand text-brand'
              : run.status.startsWith('aguardando')
                ? 'border-attention text-attention'
                : run.status === 'encaminhado'
                  ? 'border-ink text-ink'
                  : 'border-line-strong',
          )}
        >
          {RUN_STATUS[run.status] ?? run.status}
          {run.outcome ? ` · ${run.outcome === 'resolvido' ? 'resolvido' : 'não resolvido'}` : ''}
        </span>
      </div>
      <ol aria-label="Passos registrados" className="flex flex-col px-3 py-2">
        {run.checklist_results.map((res) => {
          const it = run.definition?.items.find((i) => i.code === res.item_code);
          const ic = ICON[res.result] ?? ICON.pendente!;
          return (
            <li key={res.id} className="flex items-start gap-2 py-1 text-sm">
              <ic.icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', ic.className)} />
              <span className="tabular w-10 shrink-0 text-xs text-muted">{res.item_code}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{it?.title ?? res.item_code}</span>:{' '}
                {RESULT_LABEL[res.result] ?? res.result}
                {res.measured_value != null ? ` · ${res.measured_value} ${res.unit ?? ''}` : ''}
                {res.observation ? (
                  <span className="block text-muted">{res.observation}</span>
                ) : null}
              </span>
              <span className="tabular shrink-0 text-xs text-faint">
                {res.executor_kind === 'ai'
                  ? 'IA'
                  : res.executor_kind === 'system'
                    ? 'Sistema'
                    : (res.executor?.full_name ?? 'Equipe')}{' '}
                · {formatDateTime(res.recorded_at)}
              </span>
            </li>
          );
        })}
      </ol>
      {item && !['concluido', 'cancelado', 'encaminhado'].includes(run.status) ? (
        <div className="border-t border-line bg-sunken/50 px-3 py-3">
          <p className="text-sm">
            <span className="tabular font-semibold text-brand">{item.code}</span>{' '}
            <strong>{item.title}</strong>
            <span className="ml-2 text-xs text-muted">
              {item.authorized_executor.map((e) => EXECUTOR_LABEL[e] ?? e).join(', ')}
            </span>
          </p>
          {item.instruction_by_audience?.tecnico ? (
            <p className="mt-1 text-sm">{item.instruction_by_audience.tecnico}</p>
          ) : null}
          {item.instruction_by_audience?.cliente ? (
            <p className="mt-1 text-sm text-muted">
              Para o cliente: {item.instruction_by_audience.cliente}
            </p>
          ) : null}
          {item.required_evidence?.length ? (
            <p className="mt-1 text-xs text-muted">
              Evidências: {item.required_evidence.map((e) => e.type).join(', ')}
            </p>
          ) : null}
          {active && can('checklist.run') ? (
            <RecordForm
              run={run}
              ticketId={ticketId}
              waitParam={waitParam?.param}
              restartedAt={restartedAt}
            />
          ) : null}
          {(run.status === 'aguardando_profissional' || run.status === 'aguardando_evidencia') &&
          can('checklist.run') ? (
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setDialog('resume')}>
                Retomar como equipe
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {!['concluido', 'cancelado'].includes(run.status) && can('checklist.run') ? (
        <div className="flex justify-end border-t border-line px-3 py-1.5">
          <Button size="sm" variant="quiet" onClick={() => setDialog('cancel')}>
            Cancelar execução
          </Button>
        </div>
      ) : null}
      {dialog === 'resume' ? (
        <ReasonDialog
          title="Retomar o checklist"
          label="Motivo"
          confirmLabel="Retomar"
          onConfirm={(reason) => actions.resume.mutateAsync({ run: run.id, reason })}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'cancel' ? (
        <ReasonDialog
          title="Cancelar a execução"
          description="O histórico continua registrado; pendências de evidência desta execução são canceladas."
          label="Motivo"
          confirmLabel="Cancelar execução"
          onConfirm={(reason) => actions.cancel.mutateAsync({ run: run.id, reason })}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </li>
  );
}

function RecordForm({
  run,
  ticketId,
  waitParam,
  restartedAt,
}: {
  run: TicketRun;
  ticketId: string;
  waitParam?: string;
  restartedAt?: string;
}) {
  const actions = useDiagnosticoActions(ticketId);
  const item = run.definition.items.find((i) => i.code === run.current_item_code)!;
  const [error, setError] = useState<unknown>(null);
  const [facts, setFacts] = useState('');
  const wait = waitParam ? run.definition.parameters?.[waitParam]?.value : undefined;

  return (
    <form
      className="mt-3 grid gap-3 sm:grid-cols-2"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError(null);
        const parsedFacts = Object.fromEntries(
          facts
            .split(/[,;\n]/)
            .map((x) => x.split('=').map((y) => y.trim()))
            .filter((x) => x.length === 2 && x[0] && x[1]) as [string, string][],
        );
        try {
          await actions.record.mutateAsync({
            run: run.id,
            item: item.code,
            result: String(f.get('result')),
            value: f.get('value') ? Number(f.get('value')) : null,
            observation: String(f.get('observation') ?? ''),
            facts: parsedFacts,
          });
          e.currentTarget?.reset();
          setFacts('');
        } catch (err) {
          setError(err);
        }
      }}
    >
      <SelectField name="result" label="Resultado" required defaultValue="">
        <option value="" disabled>
          Escolha
        </option>
        {CHECKLIST_RESULTS.map((r) => (
          <option key={r} value={r}>
            {RESULT_LABEL[r]}
          </option>
        ))}
      </SelectField>
      {item.measurement ? (
        <TextField
          name="value"
          type="number"
          step="any"
          label={`Valor medido (${item.measurement.unit})`}
          hint={
            item.measurement.limits.source === 'PENDENTE'
              ? 'Limites pendentes: o valor fica para avaliação humana'
              : undefined
          }
        />
      ) : (
        <TextField
          label="Fatos (opcional)"
          value={facts}
          onChange={(e) => setFacts(e.target.value)}
          hint="nome=valor, ex.: dhcp=failed, conexao=wifi"
        />
      )}
      <TextAreaField
        name="observation"
        label="Observação"
        rows={2}
        wrapperClassName="sm:col-span-2"
      />
      {waitParam ? (
        <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-2">
          <Timer aria-hidden="true" className="size-4 text-muted" />
          {restartedAt ? (
            <span>
              Reinício registrado em {formatDateTime(restartedAt)}; aguardar {wait ?? '—'} s antes
              de concluir.
            </span>
          ) : (
            <span>Registre o reinício para o sistema contar a espera de {wait ?? '—'} s.</span>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              actions.setFacts
                .mutateAsync({ run: run.id, facts: { reiniciado_em: 'agora' } })
                .catch(setError)
            }
          >
            Registrar reinício agora
          </Button>
        </div>
      ) : null}
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button variant="primary" type="submit" disabled={actions.record.isPending}>
          Registrar resultado
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-critical">
            {errorMessage(error)}
          </p>
        ) : null}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Evidências
// ---------------------------------------------------------------------------
function EvidencePanel({ ticketId, open }: { ticketId: string; open: boolean }) {
  const { can } = useOrg();
  const requests = useEvidenceRequests(ticketId);
  const analyses = useEvidenceAnalyses(ticketId);
  const types = useEvidenceTypes();
  const actions = useDiagnosticoActions(ticketId);
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const openRequests = (requests.data ?? []).filter((r) => r.status === 'aberta');

  return (
    <Panel title="Evidências">
      <h3 className="mb-2 text-sm font-semibold">Pendências</h3>
      {openRequests.length === 0 ? (
        <p className="mb-3 text-sm text-muted">Nenhuma pendência aberta.</p>
      ) : null}
      <ul className="mb-3 flex flex-col gap-1.5">
        {openRequests.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center gap-2 rounded-control bg-attention-tint px-3 py-2 text-sm"
          >
            <span className="font-medium">{r.evidence_types?.name ?? r.evidence_type}</span>
            <span className="text-muted">{r.reason}</span>
            <span className="tabular ml-auto text-xs text-muted">
              {r.requested_by_kind === 'ai'
                ? 'IA'
                : r.requested_by_kind === 'system'
                  ? 'Sistema'
                  : 'Equipe'}{' '}
              · {formatDateTime(r.created_at)}
            </span>
            {can('ticket.write') ? (
              <Button
                size="sm"
                variant="quiet"
                onClick={() =>
                  actions.closeRequest
                    .mutateAsync({ id: r.id, attachment: null, cancel: true })
                    .catch(setError)
                }
              >
                Cancelar
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {open && can('ticket.write') ? (
        <form
          className="mb-4 flex flex-wrap items-end gap-2"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setError(null);
            actions.requestEvidence
              .mutateAsync({ type: String(f.get('type')), reason: String(f.get('reason')) })
              .then(() => (e.target as HTMLFormElement).reset())
              .catch(setError);
          }}
        >
          <SelectField
            name="type"
            label="Pedir evidência"
            required
            defaultValue=""
            wrapperClassName="min-w-48"
          >
            <option value="" disabled>
              Tipo
            </option>
            {(types.data ?? []).map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </SelectField>
          <TextField
            name="reason"
            label="Por quê"
            required
            minLength={3}
            wrapperClassName="min-w-60 flex-1"
          />
          <Button type="submit" variant="secondary" disabled={actions.requestEvidence.isPending}>
            Registrar pendência
          </Button>
        </form>
      ) : null}
      <FormError error={error} />

      <h3 className="mb-2 text-sm font-semibold">Análises</h3>
      {analyses.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum arquivo enviado.</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {(analyses.data ?? []).map((a) => {
          const r = a.reviews[0];
          return (
            <li key={a.id} className="rounded-control border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{a.file_name}</span>
                {a.contains_sensitive ? (
                  <span className="text-xs text-critical">Contém credencial: acesso restrito</span>
                ) : null}
                <span className="ml-auto text-xs text-muted">
                  {ANALYSIS_STATUS[a.analysis_status] ?? a.analysis_status}
                </span>
              </div>
              {a.analysis_error && a.analysis_status !== 'analisado' ? (
                <p className="text-xs text-muted">{a.analysis_error}</p>
              ) : null}
              {r ? (
                <div className="mt-2 flex flex-col gap-1">
                  <p>
                    <span
                      className={cn(
                        'mr-2 rounded-[4px] border px-1.5 text-xs',
                        r.reviewer_kind === 'human'
                          ? 'border-brand text-brand'
                          : 'border-attention text-attention',
                      )}
                    >
                      {r.reviewer_kind === 'human'
                        ? `Confirmada por ${r.reviewer?.full_name ?? 'equipe'}`
                        : 'IA (preliminar)'}
                    </span>
                    {r.detected_type ?? 'tipo não identificado'} · {r.legibility} · confiança{' '}
                    {r.confidence}
                  </p>
                  {Object.keys((r.extracted_fields ?? {}) as object).length ? (
                    <p className="tabular text-xs">
                      {Object.entries(r.extracted_fields as Record<string, string>)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ')}
                    </p>
                  ) : null}
                  {r.uncertainties?.length ? (
                    <p className="text-xs text-muted">Incertezas: {r.uncertainties.join('; ')}</p>
                  ) : null}
                  {r.visible_risks?.length ? (
                    <p className="text-xs text-critical">
                      Risco visível: {r.visible_risks.join('; ')}
                    </p>
                  ) : null}
                  {(r.matches_registry as { compativel?: boolean } | null)?.compativel === false ? (
                    <p className="text-xs text-attention">
                      Diverge do cadastro: confirmar com o cliente (cadastro não foi alterado).
                    </p>
                  ) : null}
                  {r.request_more ? (
                    <p className="text-xs text-muted">Pedido de nova foto: {r.request_more}</p>
                  ) : null}
                </div>
              ) : null}
              {can('evidence.confirm') && a.mime_type.startsWith('image/') ? (
                confirming === a.id ? (
                  <ConfirmForm
                    attachmentId={a.id}
                    initialType={r?.detected_type ?? a.evidence_type ?? ''}
                    initialFields={(r?.extracted_fields ?? {}) as Record<string, string>}
                    onDone={() => setConfirming(null)}
                    ticketId={ticketId}
                  />
                ) : (
                  <Button
                    size="sm"
                    variant="quiet"
                    className="mt-1"
                    onClick={() => setConfirming(a.id)}
                  >
                    {r ? 'Confirmar ou corrigir análise' : 'Registrar análise'}
                  </Button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function ConfirmForm({
  attachmentId,
  initialType,
  initialFields,
  onDone,
  ticketId,
}: {
  attachmentId: string;
  initialType: string;
  initialFields: Record<string, string>;
  onDone: () => void;
  ticketId: string;
}) {
  const actions = useDiagnosticoActions(ticketId);
  const types = useEvidenceTypes();
  const [error, setError] = useState<unknown>(null);
  return (
    <form
      className="mt-2 grid gap-2 sm:grid-cols-2"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const fields = Object.fromEntries(
          ['modelo', 'serie', 'firmware', 'codigo_erro']
            .map((k) => [k, String(f.get(k) ?? '').trim()])
            .filter(([, v]) => v),
        );
        try {
          await actions.confirmReview.mutateAsync({
            attachment: attachmentId,
            legibility: String(f.get('legibility')),
            type: String(f.get('type')),
            fields,
            credential: f.get('credential') === 'on',
            note: String(f.get('note') ?? ''),
          });
          onDone();
        } catch (err) {
          setError(err);
        }
      }}
    >
      <SelectField name="legibility" label="Legibilidade" defaultValue="legivel">
        <option value="legivel">Legível</option>
        <option value="parcial">Parcial</option>
        <option value="ilegivel">Ilegível</option>
      </SelectField>
      <SelectField name="type" label="Tipo" defaultValue={initialType}>
        <option value="">Não identificado</option>
        {(types.data ?? []).map((t) => (
          <option key={t.code} value={t.code}>
            {t.name}
          </option>
        ))}
      </SelectField>
      {['modelo', 'serie', 'firmware', 'codigo_erro'].map((k) => (
        <TextField
          key={k}
          name={k}
          label={k.replace('_', ' ')}
          defaultValue={initialFields[k] ?? ''}
        />
      ))}
      <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="credential" /> Aparece senha, token ou chave (o arquivo passa a
        ser restrito)
      </label>
      <TextField name="note" label="Observação" wrapperClassName="sm:col-span-2" />
      <FormError error={error} />
      <div className="flex gap-2 sm:col-span-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={actions.confirmReview.isPending}
        >
          Salvar análise
        </Button>
        <Button size="sm" variant="quiet" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Diagnóstico
// ---------------------------------------------------------------------------
function DiagnosisPanel({ ticketId }: { ticketId: string }) {
  const { can } = useOrg();
  const list = useDiagnoses(ticketId);
  const actions = useDiagnosticoActions(ticketId);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showAll, setShowAll] = useState(false);
  const items = showAll ? (list.data ?? []) : (list.data ?? []).slice(0, 1);

  return (
    <Panel
      title="Diagnóstico"
      actions={
        can('diagnosis.write') && !writing ? (
          <Button size="sm" variant="secondary" onClick={() => setWriting(true)}>
            Registrar diagnóstico
          </Button>
        ) : null
      }
    >
      {list.data?.length === 0 && !writing ? (
        <p className="text-sm text-muted">Nenhum diagnóstico registrado.</p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.map((d) => (
          <li key={d.id} className="rounded-control border border-line p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              {d.preliminary ? (
                <span className="rounded-[4px] border border-attention px-1.5 text-xs font-semibold text-attention">
                  Preliminar
                </span>
              ) : (
                <span className="rounded-[4px] border border-brand px-1.5 text-xs font-semibold text-brand">
                  Equipe
                </span>
              )}
              <strong>{DIAGNOSIS_CATEGORY[d.category] ?? d.category}</strong>
              <span className="tabular ml-auto text-xs text-muted">
                Revisão {d.revision} ·{' '}
                {d.author_kind === 'ai' ? 'IA' : (d.author?.full_name ?? 'Equipe')} ·{' '}
                {formatDateTime(d.created_at)}
              </span>
            </p>
            <p className="mt-1">{d.summary}</p>
            {d.hypotheses.map((h, n) => (
              <div key={n} className="mt-2 rounded-control bg-sunken px-3 py-2">
                <p className="font-medium">
                  {h.hipotese}{' '}
                  <span className="text-xs text-muted">
                    (confiança {h.confianca === 'media' ? 'média' : h.confianca})
                  </span>
                </p>
                {h.favor.length ? <p className="text-xs">A favor: {h.favor.join('; ')}</p> : null}
                {h.contra.length ? <p className="text-xs">Contra: {h.contra.join('; ')}</p> : null}
              </div>
            ))}
            {d.next_step ? <p className="mt-2 text-xs">Próximo passo: {d.next_step}</p> : null}
          </li>
        ))}
      </ul>
      {(list.data?.length ?? 0) > 1 ? (
        <Button size="sm" variant="quiet" className="mt-2" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Mostrar só a última revisão' : `Ver as ${list.data!.length} revisões`}
        </Button>
      ) : null}
      {writing ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setError(null);
            const hip = String(f.get('hipotese') ?? '').trim();
            try {
              await actions.diagnose.mutateAsync({
                category: String(f.get('category')),
                summary: String(f.get('summary')),
                hypotheses: hip
                  ? [
                      {
                        hipotese: hip,
                        favor: String(f.get('favor') ?? '')
                          .split(';')
                          .map((x) => x.trim())
                          .filter(Boolean),
                        contra: String(f.get('contra') ?? '')
                          .split(';')
                          .map((x) => x.trim())
                          .filter(Boolean),
                        confianca: String(f.get('confianca')),
                      },
                    ]
                  : [],
                next: String(f.get('next') ?? ''),
                preliminary: f.get('final') !== 'on',
              });
              setWriting(false);
            } catch (err) {
              setError(err);
            }
          }}
        >
          <SelectField name="category" label="Categoria" required defaultValue="">
            <option value="" disabled>
              Escolha
            </option>
            {Object.entries(DIAGNOSIS_CATEGORY).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
          <TextAreaField name="summary" label="Resumo" required minLength={5} rows={3} />
          <TextField name="hipotese" label="Hipótese principal" />
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField name="favor" label="A favor" hint="Separe por ;" />
            <TextField name="contra" label="Contra" hint="Separe por ;" />
            <SelectField name="confianca" label="Confiança" defaultValue="media">
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
            </SelectField>
          </div>
          <TextField name="next" label="Próximo passo" />
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" name="final" /> Diagnóstico da equipe (não preliminar). Decisão
            de garantia continua separada.
          </label>
          <FormError error={error} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={actions.diagnose.isPending}>
              Salvar revisão
            </Button>
            <Button variant="quiet" onClick={() => setWriting(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Relatório de triagem
// ---------------------------------------------------------------------------
function ReportsPanel({ ticketId }: { ticketId: string }) {
  const { can } = useOrg();
  const reports = useReports(ticketId);
  const actions = useDiagnosticoActions(ticketId);
  const [error, setError] = useState<unknown>(null);

  async function download(path: string) {
    setError(null);
    const { data, error: e } = await db().storage.from('reports').createSignedUrl(path, 60);
    if (e || !data) return setError(e ?? new Error('ELB_NOT_FOUND'));
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  return (
    <Panel
      title="Relatórios"
      actions={
        can('ticket.write') ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={
              actions.report.isPending || (reports.data ?? []).some((r) => r.status === 'pendente')
            }
            onClick={() => actions.report.mutateAsync(undefined).catch(setError)}
          >
            Gerar relatório de triagem
          </Button>
        ) : null
      }
    >
      <p className="mb-2 text-xs text-muted">
        Triagem: gerada a partir dos registros do protocolo (testes, evidências, pendências,
        diagnóstico), sempre marcada PRELIMINAR.
      </p>
      {reports.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhum relatório gerado.</p>
      ) : null}
      <ul className="flex flex-col gap-1.5">
        {(reports.data ?? []).map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center gap-2 rounded-control bg-sunken px-3 py-2 text-sm"
          >
            <span className="tabular font-medium">
              {r.kind === 'comissionamento' ? 'Comissionamento' : 'Triagem'} v{r.version}
            </span>
            <span className="text-muted">{formatDateTime(r.created_at)}</span>
            {r.status === 'pendente' ? (
              <span className="ml-auto text-xs text-attention">Gerando PDF…</span>
            ) : null}
            {r.status === 'falhou' ? (
              <span className="ml-auto text-xs text-critical">Falhou: {r.error}</span>
            ) : null}
            {r.status === 'gerado' && r.storage_path ? (
              <Button
                size="sm"
                variant="quiet"
                className="ml-auto"
                onClick={() => void download(r.storage_path!)}
              >
                <FileDown aria-hidden="true" className="size-4" /> Baixar PDF
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <FormError error={error} />
    </Panel>
  );
}
