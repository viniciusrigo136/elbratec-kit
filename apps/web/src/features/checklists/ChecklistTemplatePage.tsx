import { useMemo, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Page, Loading, ErrorState, FormError, Panel } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  describeRule,
  EXECUTOR_LABEL,
  EXECUTORS,
  type ChecklistDefinition,
  type ChecklistItem,
} from './model';
import { useChecklistMutations, useChecklistTemplate, useEvidenceTypes } from './queries';
import { ApprovedImprovements } from '@/features/ia/ApprovedImprovements';

const STATUS_LABEL = {
  aprovado: 'Aprovada (em uso)',
  rascunho: 'Rascunho',
  obsoleto: 'Obsoleta',
} as const;

export function ChecklistTemplatePage() {
  const { templateId } = useParams({ strict: false }) as { templateId: string };
  const { can } = useOrg();
  const tpl = useChecklistTemplate(templateId);
  const { approve } = useChecklistMutations(templateId);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<ChecklistDefinition | null>(null);
  const [approveError, setApproveError] = useState<unknown>(null);

  if (tpl.isLoading)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (tpl.error)
    return (
      <Page>
        <ErrorState error={tpl.error} onRetry={() => tpl.refetch()} />
      </Page>
    );
  const t = tpl.data;
  if (!t)
    return (
      <Page>
        <p className="text-muted">Checklist não encontrado ou fora do seu acesso.</p>
      </Page>
    );
  const versions = t.checklist_versions;
  const current =
    versions.find((v) => v.version === selected) ??
    versions.find((v) => v.status === 'aprovado') ??
    versions[0];

  return (
    <Page>
      <Link
        to="/checklists"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Checklists
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="tabular text-sm font-semibold text-brand">{t.code}</p>
          <h1 className="text-2xl font-semibold">{t.name}</h1>
          <p className="text-sm text-muted">
            Famílias: {t.family.join(', ').toUpperCase() || '—'} · Sintomas:{' '}
            {t.symptom_tags.join(', ') || '—'}
          </p>
        </div>
        {can('checklist.edit') && !editing ? (
          <Button
            variant="secondary"
            onClick={() =>
              setEditing(
                structuredClone(current?.definition ?? { items: [] }) as ChecklistDefinition,
              )
            }
          >
            {versions.length ? 'Nova versão a partir desta' : 'Escrever a primeira versão'}
          </Button>
        ) : null}
      </header>

      <ApprovedImprovements kind="atualizacao_procedimento" templateId={t.id} />
      {editing ? (
        <Editor
          templateId={t.id}
          initial={editing}
          onDone={(v) => {
            setEditing(null);
            if (v) setSelected(v);
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <ol aria-label="Versões" className="flex flex-col gap-1">
            {versions.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => setSelected(v.version)}
                  aria-current={current?.id === v.id ? 'true' : undefined}
                  className={cn(
                    'flex w-full flex-col items-start rounded-control px-3 py-2 text-left text-sm',
                    current?.id === v.id ? 'bg-sunken' : 'hover:bg-sunken/60',
                  )}
                >
                  <span className="tabular font-semibold">Versão {v.version}</span>
                  <span
                    className={cn(
                      'text-xs',
                      v.status === 'aprovado'
                        ? 'text-brand'
                        : v.status === 'rascunho'
                          ? 'text-attention'
                          : 'text-muted',
                    )}
                  >
                    {STATUS_LABEL[v.status as keyof typeof STATUS_LABEL] ?? v.status}
                  </span>
                </button>
              </li>
            ))}
            {versions.length === 0 ? (
              <li className="text-sm text-muted">Nenhuma versão ainda.</li>
            ) : null}
          </ol>

          {current ? (
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
                <span>
                  Criada em {formatDateTime(current.created_at)}
                  {current.author?.full_name ? ` por ${current.author.full_name}` : ''}
                </span>
                {current.change_note ? <span>· {current.change_note}</span> : null}
                {current.approved_at ? (
                  <span>
                    · Aprovada em {formatDateTime(current.approved_at)}
                    {current.approver?.full_name ? ` por ${current.approver.full_name}` : ''}
                  </span>
                ) : null}
              </div>
              {current.status === 'rascunho' && can('checklist.approve') ? (
                <div className="flex flex-col items-start gap-2 rounded-panel border border-attention bg-attention-tint p-3">
                  <p className="text-sm">
                    Rascunho: confira passos, executores e regras. Ao aprovar, esta versão passa a
                    ser usada em novos atendimentos; a versão aprovada anterior fica obsoleta.
                  </p>
                  <Button
                    variant="primary"
                    disabled={approve.isPending}
                    onClick={() => {
                      setApproveError(null);
                      approve.mutateAsync(current.id).catch(setApproveError);
                    }}
                  >
                    Aprovar versão {current.version}
                  </Button>
                  <FormError error={approveError} />
                </div>
              ) : null}
              <DefinitionView def={current.definition} />
            </div>
          ) : null}
        </div>
      )}
    </Page>
  );
}

function DefinitionView({ def }: { def: ChecklistDefinition }) {
  const params = Object.entries(def.parameters ?? {});
  return (
    <div className="flex flex-col gap-4">
      {params.length ? (
        <Panel title="Parâmetros">
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[220px_1fr]">
            {params.map(([k, p]) => (
              <div key={k} className="contents">
                <dt className="tabular text-muted">{k}</dt>
                <dd>
                  <span className="tabular font-semibold">
                    {p.value} {p.unit ?? ''}
                  </span>
                  {p.status ? <span className="text-xs text-attention"> · {p.status}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      ) : null}
      <ol className="flex flex-col gap-3">
        {def.items.map((i) => (
          <li key={i.code} className="rounded-panel border border-line p-4">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="tabular text-sm font-semibold text-brand">{i.code}</span>
              <h3 className="font-semibold">{i.title}</h3>
              <span className="ml-auto flex flex-wrap gap-1">
                {i.authorized_executor.map((e) => (
                  <span
                    key={e}
                    className="rounded-[4px] border border-line px-1.5 text-xs text-muted"
                  >
                    {EXECUTOR_LABEL[e] ?? e}
                  </span>
                ))}
              </span>
            </div>
            {i.objective && i.objective !== i.title ? (
              <p className="mt-1 text-sm text-muted">{i.objective}</p>
            ) : null}
            <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[150px_1fr]">
              {i.instruction_by_audience?.cliente ? (
                <>
                  <dt className="text-muted">Para o cliente</dt>
                  <dd>{i.instruction_by_audience.cliente}</dd>
                </>
              ) : null}
              {i.instruction_by_audience?.tecnico ? (
                <>
                  <dt className="text-muted">Para o técnico</dt>
                  <dd>{i.instruction_by_audience.tecnico}</dd>
                </>
              ) : null}
              {i.required_evidence?.length ? (
                <>
                  <dt className="text-muted">Evidências</dt>
                  <dd>{i.required_evidence.map((e) => e.type).join(', ')}</dd>
                </>
              ) : null}
              {i.measurement ? (
                <>
                  <dt className="text-muted">Medição</dt>
                  <dd>
                    {i.measurement.quantity} ({i.measurement.unit}) ·{' '}
                    {i.measurement.limits.source === 'PENDENTE' ? (
                      <span className="text-attention">
                        limites pendentes de aprovação: sem avaliação automática
                      </span>
                    ) : (
                      `${i.measurement.limits.min ?? '—'} a ${i.measurement.limits.max ?? '—'}`
                    )}
                  </dd>
                </>
              ) : null}
              {i.preconditions?.length ? (
                <>
                  <dt className="text-muted">Pré-condição</dt>
                  <dd>
                    {i.preconditions.map((p) => `aguardar ${p.param} após ${p.fact}`).join('; ')}
                  </dd>
                </>
              ) : null}
              {i.expected_result ? (
                <>
                  <dt className="text-muted">Esperado</dt>
                  <dd>{i.expected_result}</dd>
                </>
              ) : null}
            </dl>
            {i.advance_rules?.length ? (
              <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 text-sm">
                {i.advance_rules.map((r, n) => (
                  <li key={n} className="text-ink">
                    {describeRule(r)}
                  </li>
                ))}
                <li className="text-xs text-muted">
                  Sem regra que se aplique: o sistema oferece profissional ou encaminha à equipe.
                </li>
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function emptyItem(n: number): ChecklistItem {
  return {
    code: `N-${String(n).padStart(2, '0')}`,
    title: '',
    objective: '',
    instruction_by_audience: { cliente: '', tecnico: '' },
    authorized_executor: ['tecnico'],
    required_evidence: [],
    preconditions: [],
    expected_result: '',
    advance_rules: [],
  };
}

/** Editor sem código: textos, executores, evidências e parâmetros em formulário; regras em JSON validado pelo banco. */
function Editor({
  templateId,
  initial,
  onDone,
}: {
  templateId: string;
  initial: ChecklistDefinition;
  onDone: (version?: number) => void;
}) {
  const { save } = useChecklistMutations(templateId);
  const evidence = useEvidenceTypes();
  const [def, setDef] = useState<ChecklistDefinition>(initial);
  const [rulesText, setRulesText] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      initial.items.map((i, n) => [n, JSON.stringify(i.advance_rules ?? [], null, 2)]),
    ),
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const codes = useMemo(() => def.items.map((i) => i.code), [def.items]);

  const setItem = (n: number, patch: Partial<ChecklistItem>) =>
    setDef((d) => ({ ...d, items: d.items.map((it, k) => (k === n ? { ...it, ...patch } : it)) }));
  const move = (n: number, dir: -1 | 1) =>
    setDef((d) => {
      const items = [...d.items];
      const [x] = items.splice(n, 1);
      items.splice(n + dir, 0, x!);
      return { ...d, items };
    });

  async function submit() {
    setError(null);
    setLocalError(null);
    const items: ChecklistItem[] = [];
    for (const [n, it] of def.items.entries()) {
      try {
        const rules = JSON.parse(rulesText[n] ?? '[]');
        if (!Array.isArray(rules)) throw new Error();
        items.push({ ...it, advance_rules: rules });
      } catch {
        setLocalError(`As regras do item ${it.code} não são um JSON válido (lista de regras).`);
        return;
      }
    }
    try {
      const v = await save.mutateAsync({ definition: { ...def, items }, note });
      onDone(v);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-control border border-line bg-sunken px-3 py-2 text-sm">
        A nova versão fica em <strong>rascunho</strong>. O banco valida a estrutura (códigos,
        destinos, executores, evidências) antes de gravar. Valores elétricos só com fonte aprovada.
      </p>
      {Object.keys(def.parameters ?? {}).length ? (
        <Panel title="Parâmetros">
          <div className="grid gap-3 sm:grid-cols-3">
            {Object.entries(def.parameters ?? {}).map(([k, p]) => (
              <TextField
                key={k}
                label={k}
                type="number"
                value={p.value}
                hint={p.status}
                onChange={(e) =>
                  setDef((d) => ({
                    ...d,
                    parameters: { ...d.parameters, [k]: { ...p, value: Number(e.target.value) } },
                  }))
                }
              />
            ))}
          </div>
        </Panel>
      ) : null}
      <ol className="flex flex-col gap-3">
        {def.items.map((it, n) => (
          <li key={n} className="rounded-panel border border-line p-4">
            <fieldset className="flex flex-col gap-3">
              <legend className="sr-only">Item {it.code}</legend>
              <div className="grid gap-3 sm:grid-cols-[140px_1fr_auto]">
                <TextField
                  label="Código"
                  value={it.code}
                  onChange={(e) => setItem(n, { code: e.target.value.toUpperCase() })}
                />
                <TextField
                  label="Título"
                  value={it.title}
                  onChange={(e) => setItem(n, { title: e.target.value })}
                />
                <div className="flex items-end gap-1">
                  <Button
                    variant="quiet"
                    size="sm"
                    aria-label="Subir item"
                    disabled={n === 0}
                    onClick={() => move(n, -1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    variant="quiet"
                    size="sm"
                    aria-label="Descer item"
                    disabled={n === def.items.length - 1}
                    onClick={() => move(n, 1)}
                  >
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    variant="quiet"
                    size="sm"
                    aria-label={`Remover item ${it.code}`}
                    onClick={() => {
                      setDef((d) => ({ ...d, items: d.items.filter((_, k) => k !== n) }));
                      setRulesText((r) =>
                        Object.fromEntries(
                          Object.entries(r)
                            .filter(([k]) => Number(k) !== n)
                            .map(([k, v]) => [Number(k) > n ? Number(k) - 1 : k, v]),
                        ),
                      );
                    }}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </div>
              <TextAreaField
                label="Instrução para o cliente"
                rows={2}
                value={it.instruction_by_audience?.cliente ?? ''}
                onChange={(e) =>
                  setItem(n, {
                    instruction_by_audience: {
                      ...it.instruction_by_audience,
                      cliente: e.target.value,
                    },
                  })
                }
              />
              <TextAreaField
                label="Instrução para o técnico"
                rows={2}
                value={it.instruction_by_audience?.tecnico ?? ''}
                onChange={(e) =>
                  setItem(n, {
                    instruction_by_audience: {
                      ...it.instruction_by_audience,
                      tecnico: e.target.value,
                    },
                  })
                }
              />
              <TextField
                label="Resultado esperado"
                value={it.expected_result ?? ''}
                onChange={(e) => setItem(n, { expected_result: e.target.value })}
              />
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Quem pode executar</legend>
                <div className="flex flex-wrap gap-3">
                  {EXECUTORS.map((ex) => (
                    <label key={ex} className="inline-flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={it.authorized_executor.includes(ex)}
                        onChange={(e) =>
                          setItem(n, {
                            authorized_executor: e.target.checked
                              ? [...it.authorized_executor, ex]
                              : it.authorized_executor.filter((x) => x !== ex),
                          })
                        }
                      />
                      {EXECUTOR_LABEL[ex]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Evidências pedidas neste passo</legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {(evidence.data ?? []).map((ev) => (
                    <label key={ev.code} className="inline-flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={Boolean(it.required_evidence?.some((r) => r.type === ev.code))}
                        onChange={(e) =>
                          setItem(n, {
                            required_evidence: e.target.checked
                              ? [...(it.required_evidence ?? []), { type: ev.code, min: 1 }]
                              : (it.required_evidence ?? []).filter((r) => r.type !== ev.code),
                          })
                        }
                      />
                      {ev.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <TextAreaField
                label="Regras de avanço (avançado)"
                hint={`Lista JSON. Itens disponíveis: ${codes.join(', ')}. Ex.: [{"when":{"result":"aprovado"},"action":"goto","goto":"P1"}]`}
                rows={5}
                className="font-mono text-xs"
                value={rulesText[n] ?? '[]'}
                onChange={(e) => setRulesText((r) => ({ ...r, [n]: e.target.value }))}
              />
            </fieldset>
          </li>
        ))}
      </ol>
      <Button
        variant="secondary"
        className="self-start"
        onClick={() => {
          setDef((d) => ({ ...d, items: [...d.items, emptyItem(d.items.length + 1)] }));
          setRulesText((r) => ({ ...r, [def.items.length]: '[]' }));
        }}
      >
        <Plus aria-hidden="true" className="size-4" /> Adicionar item
      </Button>
      <TextField
        label="O que mudou nesta versão"
        required
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {localError ? (
        <p role="alert" className="text-sm text-critical">
          {localError}
        </p>
      ) : null}
      <FormError error={error} />
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={save.isPending || !note.trim()}
          onClick={() => void submit()}
        >
          Salvar como rascunho
        </Button>
        <Button variant="quiet" onClick={() => onDone()}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
