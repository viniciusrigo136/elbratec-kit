import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  Page,
  PageHeader,
  Panel,
  Loading,
  ErrorState,
  FormError,
  tableClass,
} from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  PROMPT_KEYS,
  useAiMutations,
  useAiRuns,
  useModelConfigs,
  usePromptVersions,
} from './queries';
import { useIntegrationStatus } from '@/features/integracoes/queries';
import { ApprovedImprovements } from './ApprovedImprovements';

const PURPOSE: Record<string, string> = {
  atendimento: 'Atendimento',
  classificacao: 'Classificação',
  visao: 'Análise de imagens',
  embeddings: 'Busca semântica',
  transcricao: 'Transcrição',
};

const OUTCOME: Record<string, { label: string; className: string }> = {
  respondido: { label: 'Respondido', className: 'text-brand' },
  encaminhado: { label: 'Encaminhado a humano', className: 'text-ink' },
  bloqueado_validador: { label: 'Bloqueado pelo validador', className: 'text-attention' },
  descartado_controle: { label: 'Descartado: humano assumiu', className: 'text-muted' },
  recusado: { label: 'Recusado pelo modelo', className: 'text-attention' },
  erro: { label: 'Erro', className: 'text-critical' },
  nao_configurado: { label: 'IA não configurada', className: 'text-muted' },
};

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const EFFORT_LABEL: Record<string, string> = {
  low: 'Baixo (mais rápido)',
  medium: 'Médio (recomendado)',
  high: 'Alto',
  xhigh: 'Muito alto',
  max: 'Máximo (mais lento e caro)',
};

/** Configuração da IA sem código: modelos, prompts versionados com avaliação obrigatória, execuções. */
export function ConfiguracoesIaPage() {
  const { can } = useOrg();
  const [key, setKey] = useState<string>('atendimento');
  const ai = useIntegrationStatus('ai_text');

  return (
    <Page>
      <PageHeader
        title="Configurações da IA"
        actions={
          <>
            <Link
              to="/configuracoes/ia/avaliacoes"
              className="inline-flex h-10 items-center rounded-control border border-line px-3 text-sm font-medium hover:border-line-strong"
            >
              Avaliar respostas
            </Link>
            <Link
              to="/configuracoes/ia/qualidade"
              className="inline-flex h-10 items-center rounded-control border border-line px-3 text-sm font-medium hover:border-line-strong"
            >
              Indicadores de qualidade
            </Link>
          </>
        }
        description="Modelos, prompts e histórico de execuções. Uma versão de prompt só entra em uso depois de passar na avaliação de regressão e ser ativada por quem tem alçada."
      />
      {ai.data && ai.data.status !== 'ativa' ? (
        <p
          role="note"
          className="mt-4 rounded-control border border-attention bg-attention-tint px-3 py-2 text-sm"
        >
          Provedor de IA não configurado no servidor: as conversas vão direto para a equipe, com
          aviso. A chave fica nos segredos do worker, nunca aqui.
        </p>
      ) : null}
      <div className="mt-6 flex flex-col gap-6">
        <ApprovedImprovements kind="alteracao_prompt" />
        <ModelsPanel editable={can('ai.config')} />
        <Panel
          title="Prompts"
          actions={
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">Finalidade</span>
              <select
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="h-9 rounded-control border border-line bg-surface px-2 text-sm"
              >
                {PROMPT_KEYS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          }
        >
          {!can('ai.config') ? (
            <p className="text-sm text-muted">
              Seu perfil não tem acesso aos prompts. Quem configura a IA (permissão “Configurar IA”)
              vê e edita as versões aqui.
            </p>
          ) : null}
          {can('ai.config') ? (
            <PromptVersions
              promptKey={key}
              canEdit={can('ai.config')}
              canPublish={can('prompt.publish')}
            />
          ) : null}
        </Panel>
        <RunsPanel />
      </div>
    </Page>
  );
}

function ModelsPanel({ editable }: { editable: boolean }) {
  const models = useModelConfigs();
  const [editing, setEditing] = useState<string | null>(null);
  const row = models.data?.find((m) => m.purpose === editing);
  return (
    <Panel title="Modelos">
      {models.isLoading ? <Loading /> : null}
      {models.error ? <ErrorState error={models.error} onRetry={() => models.refetch()} /> : null}
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th>Finalidade</th>
              <th>Provedor</th>
              <th>Modelo</th>
              <th>Parâmetros</th>
              <th>Alterado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(models.data ?? []).map((m) => {
              const p = m.params as Record<string, unknown>;
              return (
                <tr key={m.id}>
                  <td>{PURPOSE[m.purpose] ?? m.purpose}</td>
                  <td>{m.provider}</td>
                  <td className="tabular">{m.model}</td>
                  <td className="text-muted">
                    {[
                      p.effort ? `esforço ${String(p.effort)}` : null,
                      p.max_tokens ? `até ${String(p.max_tokens)} tokens` : null,
                      p.fallbacks === 'default' ? 'reserva automática ativa' : null,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </td>
                  <td className="tabular text-muted">
                    {formatDateTime(m.updated_at)}
                    {m.editor?.full_name ? `, ${m.editor.full_name}` : ''}
                  </td>
                  <td>
                    {editable && m.purpose === 'atendimento' ? (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(m.purpose)}>
                        Alterar
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">
        “Reserva automática” usa outro modelo do provedor se o principal estiver sobrecarregado ou
        recusar a solicitação; a execução registra qual modelo respondeu.
      </p>
      {row ? (
        <ModelDialog
          purpose={row.purpose}
          model={row.model}
          params={row.params as Record<string, unknown>}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Panel>
  );
}

function ModelDialog({
  purpose,
  model,
  params,
  onClose,
}: {
  purpose: string;
  model: string;
  params: Record<string, unknown>;
  onClose: () => void;
}) {
  const { setModel } = useAiMutations('atendimento');
  const [error, setError] = useState<unknown>(null);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Modelo de ${PURPOSE[purpose] ?? purpose}`}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError(null);
          try {
            await setModel.mutateAsync({
              purpose,
              model: String(f.get('model')).trim(),
              params: {
                effort: String(f.get('effort')),
                max_tokens: Number(f.get('max_tokens')),
                fallbacks: f.get('fallbacks') ? 'default' : 'none',
              },
            });
            onClose();
          } catch (err) {
            setError(err);
          }
        }}
      >
        <TextField name="model" label="Identificador do modelo" required defaultValue={model} />
        <SelectField name="effort" label="Esforço" defaultValue={String(params.effort ?? 'medium')}>
          {EFFORTS.map((e) => (
            <option key={e} value={e}>
              {EFFORT_LABEL[e]}
            </option>
          ))}
        </SelectField>
        <TextField
          name="max_tokens"
          label="Limite de tokens por resposta"
          type="number"
          min={1024}
          max={64000}
          defaultValue={String(params.max_tokens ?? 16000)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="fallbacks" defaultChecked={params.fallbacks !== 'none'} />
          Reserva automática de modelo
        </label>
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={setModel.isPending}>
            Salvar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function PromptVersions({
  promptKey,
  canEdit,
  canPublish,
}: {
  promptKey: string;
  canEdit: boolean;
  canPublish: boolean;
}) {
  const versions = usePromptVersions(promptKey);
  const { save, activate } = useAiMutations(promptKey);
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [activateError, setActivateError] = useState<unknown>(null);

  if (versions.isLoading) return <Loading />;
  if (versions.error)
    return <ErrorState error={versions.error} onRetry={() => versions.refetch()} />;
  const list = versions.data ?? [];
  const current =
    list.find((v) => v.version === selected) ?? list.find((v) => v.status === 'ativo') ?? list[0];

  if (list.length === 0 && draft === null)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted">Nenhuma versão cadastrada para esta finalidade.</p>
        {canEdit ? (
          <Button variant="secondary" onClick={() => setDraft('')}>
            Escrever a primeira versão
          </Button>
        ) : null}
      </div>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <ol aria-label="Versões" className="flex flex-col gap-1">
        {list.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => {
                setSelected(v.version);
                setDraft(null);
                setActivateError(null);
              }}
              aria-current={current?.version === v.version ? 'true' : undefined}
              className={cn(
                'flex w-full flex-col items-start rounded-control px-3 py-2 text-left text-sm',
                current?.version === v.version && draft === null
                  ? 'bg-sunken'
                  : 'hover:bg-sunken/60',
              )}
            >
              <span className="flex w-full items-center gap-2">
                <span className="tabular font-semibold">Versão {v.version}</span>
                <span
                  className={cn(
                    'ml-auto rounded-[4px] border px-1.5 text-xs',
                    v.status === 'ativo' ? 'border-brand text-brand' : 'border-line text-muted',
                  )}
                >
                  {v.status === 'ativo'
                    ? 'Em uso'
                    : v.status === 'rascunho'
                      ? 'Rascunho'
                      : 'Arquivada'}
                </span>
              </span>
              <span className="text-xs text-muted">
                {v.lastEval
                  ? `Avaliação ${v.lastEval.status === 'aprovado' ? 'aprovada' : 'reprovada'}: ${v.lastEval.passed} ok, ${v.lastEval.failed} falhas`
                  : 'Sem avaliação'}
              </span>
            </button>
          </li>
        ))}
        {canEdit ? (
          <li className="mt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setDraft(list.find((v) => v.status === 'ativo')?.content ?? current?.content ?? '')
              }
            >
              Nova versão a partir da em uso
            </Button>
          </li>
        ) : null}
      </ol>

      {draft !== null ? (
        <DraftEditor
          initial={draft}
          onCancel={() => setDraft(null)}
          onSave={async (content, note) => {
            const v = await save.mutateAsync({ content, note });
            setDraft(null);
            setSelected(Number(v));
          }}
        />
      ) : current ? (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>
              Criada em {formatDateTime(current.created_at)}
              {current.author?.full_name ? ` por ${current.author.full_name}` : ''}
            </span>
            {current.change_note ? <span>· {current.change_note}</span> : null}
          </div>
          <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-control border border-line bg-sunken p-3 text-xs leading-relaxed">
            {current.content}
          </pre>
          {current.status !== 'ativo' && canPublish ? (
            <div className="flex flex-col items-start gap-2">
              <Button
                variant="primary"
                disabled={activate.isPending}
                onClick={() => {
                  setActivateError(null);
                  activate.mutateAsync(current.version).catch(setActivateError);
                }}
              >
                Ativar versão {current.version}
              </Button>
              {!current.lastEval || current.lastEval.status !== 'aprovado' ? (
                <p className="text-xs text-muted">
                  Antes de ativar, rode a avaliação no servidor:{' '}
                  <code>pnpm eval -- --versao {current.version}</code>. Sem avaliação aprovada o
                  banco recusa a ativação.
                </p>
              ) : null}
              <FormError error={activateError} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function DraftEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (content: string, note: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex min-w-0 flex-col gap-3"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setPending(true);
        setError(null);
        try {
          await onSave(String(f.get('content')), String(f.get('note') ?? ''));
        } catch (err) {
          setError(err);
        } finally {
          setPending(false);
        }
      }}
    >
      <TextAreaField
        name="content"
        label="Texto do prompt"
        required
        rows={18}
        defaultValue={initial}
      />
      <TextField name="note" label="O que mudou" required minLength={4} maxLength={300} />
      <p className="text-xs text-muted">
        A nova versão fica como rascunho. As regras críticas (protocolo, garantia, risco, controle
        humano) são impostas pelo banco e não dependem deste texto.
      </p>
      <FormError error={error} />
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={pending}>
          Salvar rascunho
        </Button>
      </div>
    </form>
  );
}

function RunsPanel() {
  const runs = useAiRuns();
  return (
    <Panel title="Execuções recentes">
      {runs.isLoading ? <Loading /> : null}
      {runs.error ? <ErrorState error={runs.error} onRetry={() => runs.refetch()} /> : null}
      {runs.data?.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma execução registrada ainda.</p>
      ) : null}
      {runs.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Resultado</th>
                <th>Modelo</th>
                <th className="text-right">Tokens (entrada/saída)</th>
                <th className="text-right">Tempo</th>
              </tr>
            </thead>
            <tbody>
              {runs.data.map((r) => {
                const o = OUTCOME[r.outcome] ?? { label: r.outcome, className: '' };
                return (
                  <tr key={r.id}>
                    <td className="tabular">{formatDateTime(r.created_at)}</td>
                    <td>
                      <span className={o.className}>{o.label}</span>
                      {r.error ? <p className="text-xs text-muted">{r.error}</p> : null}
                    </td>
                    <td className="tabular">{r.model ?? '—'}</td>
                    <td className="tabular text-right">
                      {r.input_tokens != null ? `${r.input_tokens} / ${r.output_tokens ?? 0}` : '—'}
                    </td>
                    <td className="tabular text-right">
                      {r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)} s` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}
