import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { db, useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { EVENT_LABEL } from './labels';
import { UploadPolicyPanel } from './UploadPolicyPanel';

const MANDATORY = ['admin', 'gestor', 'responsavel_tecnico'];
const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  gestor: 'Gestor',
  responsavel_tecnico: 'Responsável técnico',
  tecnico: 'Técnico',
  atendente: 'Atendente',
};

/** Segurança da organização: MFA por papel, recuperação de acesso, situação dos membros, arquivos e eventos. */
export function SegurancaAdminPage() {
  const { can } = useOrg();
  return (
    <Page>
      <PageHeader
        title="Segurança"
        description="Verificação em duas etapas, recuperação de acesso com dupla checagem, política de arquivos recebidos e registro de eventos."
      />
      <div className="mt-6 flex flex-col gap-6">
        {can('security.manage') ? <PolicyPanel /> : null}
        {can('user.manage') ? <RecoveryPanel /> : null}
        {can('user.manage') ? <MembersPanel /> : null}
        {can('security.manage') ? <UploadPolicyPanel /> : null}
        <EventsPanel />
      </div>
    </Page>
  );
}

function PolicyPanel() {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ['security-settings', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('security_settings')
        .select('*')
        .eq('organization_id', orgId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (v: { roles: string[]; threshold: number; minutes: number }) => {
      const { error } = await db().rpc('security_settings_update', {
        p_org: orgId,
        p_roles: v.roles,
        p_threshold: v.threshold,
        p_minutes: v.minutes,
      });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['security-settings', orgId] }),
  });
  if (settings.isLoading)
    return (
      <Panel title="Verificação em duas etapas">
        <Loading />
      </Panel>
    );
  const roles = settings.data?.mfa_required_roles ?? MANDATORY;
  const enforced = settings.data?.mfa_enforced ?? true;
  return (
    <Panel title="Verificação em duas etapas (MFA)">
      <MfaEnforcementSwitch enforced={enforced} />
      {enforced ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              roles: f.getAll('role').map(String),
              threshold: Number(f.get('threshold')),
              minutes: Number(f.get('minutes')),
            });
          }}
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              Papéis que só acessam com autenticador
            </legend>
            <div className="flex flex-wrap gap-4">
              {Object.entries(ROLE_LABEL).map(([code, label]) => (
                <label key={code} className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="role"
                    value={code}
                    defaultChecked={roles.includes(code)}
                    disabled={MANDATORY.includes(code)}
                  />
                  {label}
                  {MANDATORY.includes(code) ? (
                    <span className="text-xs text-muted">(obrigatório)</span>
                  ) : null}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              Clientes podem ativar no portal (opcional). Operações sensíveis (usuários,
              integrações, IA, garantia, aprovações) exigem o código para qualquer pessoa.
            </p>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              name="threshold"
              type="number"
              min={3}
              max={20}
              label="Bloquear após tentativas erradas"
              defaultValue={settings.data?.lockout_threshold ?? 5}
            />
            <TextField
              name="minutes"
              type="number"
              min={5}
              max={1440}
              label="Janela e duração do bloqueio (minutos)"
              defaultValue={settings.data?.lockout_minutes ?? 15}
            />
          </div>
          <FormError error={save.error} />
          <Button type="submit" variant="primary" className="self-start" disabled={save.isPending}>
            {save.isSuccess ? 'Salvo' : 'Salvar política'}
          </Button>
        </form>
      ) : null}
    </Panel>
  );
}

function RecoveryPanel() {
  const { orgId, userId } = useOrg();
  const qc = useQueryClient();
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean; name: string } | null>(
    null,
  );
  const [opening, setOpening] = useState(false);
  const list = useQuery({
    queryKey: ['mfa-recovery', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('mfa_recovery_requests')
        .select(
          'id, status, reason, self_request, created_at, expires_at, decided_at, verification_method, target_profile_id, requested_by, target:profiles!mfa_recovery_requests_target_profile_id_fkey(full_name), requester:profiles!mfa_recovery_requests_requested_by_fkey(full_name), decider:profiles!mfa_recovery_requests_decided_by_fkey(full_name)',
        )
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['mfa-recovery', orgId] });
  return (
    <Panel
      title="Recuperação de acesso"
      actions={
        <Button size="sm" variant="secondary" onClick={() => setOpening(true)}>
          Abrir pedido para um membro
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Quem perdeu o autenticador pede a recuperação na tela de código. A liberação exige outra
        pessoa (nunca quem pediu nem o próprio usuário) e o registro de como a identidade foi
        confirmada. Ao aprovar, os autenticadores antigos e as sessões do usuário são encerrados.
      </p>
      {list.isLoading ? <Loading /> : null}
      {list.error ? <ErrorState error={list.error} /> : null}
      {list.data?.length === 0 ? <p className="text-sm text-muted">Nenhum pedido.</p> : null}
      <ul className="flex flex-col gap-2">
        {(list.data ?? []).map((r) => {
          const pending = r.status === 'pendente' && new Date(r.expires_at) > new Date();
          const mine = r.requested_by === userId || r.target_profile_id === userId;
          return (
            <li
              key={r.id}
              className={cn(
                'rounded-control border p-3 text-sm',
                pending ? 'border-attention' : 'border-line',
              )}
            >
              <p className="flex flex-wrap items-center gap-2">
                <strong>{r.target?.full_name}</strong>
                <span className="text-muted">
                  {r.self_request
                    ? 'pediu a recuperação'
                    : `pedido aberto por ${r.requester?.full_name}`}{' '}
                  em {formatDateTime(r.created_at)}
                </span>
                <span className="ml-auto text-xs">
                  {pending
                    ? 'Pendente'
                    : r.status === 'executada'
                      ? `Executada por ${r.decider?.full_name}`
                      : r.status === 'rejeitada'
                        ? 'Recusada'
                        : 'Expirada'}
                </span>
              </p>
              <p className="text-muted">Motivo: {r.reason}</p>
              {r.verification_method ? (
                <p className="text-xs text-muted">
                  Identidade confirmada por: {r.verification_method}
                </p>
              ) : null}
              {pending ? (
                mine ? (
                  <p className="mt-1 text-xs text-muted">
                    Outra pessoa precisa decidir este pedido.
                  </p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        setDeciding({ id: r.id, approve: true, name: r.target?.full_name ?? '' })
                      }
                    >
                      Aprovar e redefinir
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() =>
                        setDeciding({ id: r.id, approve: false, name: r.target?.full_name ?? '' })
                      }
                    >
                      Recusar
                    </Button>
                  </div>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
      {deciding ? (
        <DecideDialog
          {...deciding}
          onClose={() => {
            setDeciding(null);
            void refresh();
          }}
        />
      ) : null}
      {opening ? (
        <OpenRequestDialog
          onClose={() => {
            setOpening(false);
            void refresh();
          }}
        />
      ) : null}
    </Panel>
  );
}

function DecideDialog({
  id,
  approve,
  name,
  onClose,
}: {
  id: string;
  approve: boolean;
  name: string;
  onClose: () => void;
}) {
  const [error, setError] = useState<unknown>(null);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={approve ? `Redefinir o autenticador de ${name}` : `Recusar o pedido de ${name}`}
      description={
        approve
          ? 'Confirme a identidade por um canal independente (telefone cadastrado, vídeo com documento) antes de aprovar.'
          : undefined
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const { error: err } = await db().rpc('mfa_recovery_decide', {
            p_request: id,
            p_approve: approve,
            p_verification: String(f.get('verification') ?? ''),
            p_reason: String(f.get('reason')),
          });
          if (err) return setError(err);
          onClose();
        }}
      >
        {approve ? (
          <TextField
            name="verification"
            label="Como a identidade foi confirmada"
            required
            minLength={5}
            hint="Ex.: ligação para o telefone do cadastro + documento por vídeo"
          />
        ) : null}
        <TextAreaField name="reason" label="Observação" required rows={2} />
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary">
            {approve ? 'Aprovar e redefinir' : 'Recusar'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function OpenRequestDialog({ onClose }: { onClose: () => void }) {
  const { orgId, userId } = useOrg();
  const members = useMembers();
  const [error, setError] = useState<unknown>(null);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title="Abrir pedido de recuperação"
      description="Outra pessoa com acesso de administração precisará aprovar."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const { error: err } = await db().rpc('mfa_recovery_request', {
            p_org: orgId,
            p_target: String(f.get('target')),
            p_reason: String(f.get('reason')),
          });
          if (err) return setError(err);
          onClose();
        }}
      >
        <SelectField name="target" label="Membro" required defaultValue="">
          <option value="" disabled>
            Escolha
          </option>
          {(members.data ?? [])
            .filter((m) => m.profile_id !== userId)
            .map((m) => (
              <option key={m.profile_id} value={m.profile_id}>
                {m.full_name}
              </option>
            ))}
        </SelectField>
        <TextAreaField name="reason" label="Motivo" required minLength={5} rows={2} />
        <FormError error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary">
            Abrir pedido
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function useMembers() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['security-members', orgId],
    queryFn: async () => {
      const { data, error } = await db().rpc('security_members_status', { p_org: orgId });
      if (error) throw error;
      return data ?? [];
    },
  });
}

function MembersPanel() {
  const members = useMembers();
  return (
    <Panel title="Situação dos membros">
      {members.isLoading ? <Loading /> : null}
      {members.error ? <ErrorState error={members.error} /> : null}
      {members.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Papéis</th>
                <th>MFA</th>
                <th>Último acesso</th>
                <th>Último bloqueio</th>
              </tr>
            </thead>
            <tbody>
              {members.data.map((m) => (
                <tr key={m.profile_id}>
                  <td>
                    {m.full_name}
                    <span className="block text-xs text-muted">{m.email}</span>
                  </td>
                  <td className="text-muted">
                    {(m.roles ?? [])
                      .filter(Boolean)
                      .map((r) => ROLE_LABEL[r] ?? r)
                      .join(', ') || 'Cliente'}
                  </td>
                  <td>
                    <MfaBadge required={m.mfa_obrigatorio} factors={m.fatores} />
                  </td>
                  <td className="tabular">
                    {m.ultimo_acesso ? formatDateTime(m.ultimo_acesso) : '—'}
                  </td>
                  <td className="tabular">
                    {m.ultimo_bloqueio ? formatDateTime(m.ultimo_bloqueio) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}

function MfaBadge({ required, factors }: { required: boolean; factors: number }): ReactNode {
  if (factors > 0) return <span className="text-brand">Ativo ({factors})</span>;
  if (required) return <span className="font-semibold text-critical">Pendente (obrigatório)</span>;
  return <span className="text-muted">Não ativado</span>;
}

function EventsPanel() {
  const { orgId } = useOrg();
  const [type, setType] = useState('');
  const events = useQuery({
    queryKey: ['security-events', orgId, type],
    refetchInterval: 30_000,
    queryFn: async () => {
      let q = db()
        .from('security_events')
        .select('id, event_type, source, ip, detail, created_at, profile:profiles(full_name)')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (type) q = q.eq('event_type', type);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <Panel
      title="Eventos de segurança"
      actions={
        <select
          aria-label="Filtrar por tipo"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="h-9 rounded-control border border-line bg-surface px-2 text-sm"
        >
          <option value="">Todos</option>
          {Object.entries(EVENT_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      }
    >
      {events.isLoading ? <Loading /> : null}
      {events.error ? <ErrorState error={events.error} /> : null}
      {events.data?.length === 0 ? <p className="text-sm text-muted">Nenhum evento.</p> : null}
      {events.data?.length ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Pessoa</th>
                <th>Evento</th>
                <th>Origem</th>
              </tr>
            </thead>
            <tbody>
              {events.data.map((e) => (
                <tr key={e.id}>
                  <td className="tabular">{formatDateTime(e.created_at)}</td>
                  <td>{e.profile?.full_name ?? '—'}</td>
                  <td
                    className={cn(/bloqueado|falha|ameaca/.test(e.event_type) && 'text-critical')}
                  >
                    {EVENT_LABEL[e.event_type] ?? e.event_type}
                  </td>
                  <td className="tabular text-muted">{(e.ip as string | null) ?? e.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}

/** Exigência de MFA na organização (ADR-076). Desligar pede motivo e fica nos eventos de segurança. */
function MfaEnforcementSwitch({ enforced }: { enforced: boolean }) {
  const { orgId, can } = useOrg();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const set = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await db().rpc('security_mfa_enforcement_set', {
        p_org: orgId,
        p_enforced: v,
        p_reason: reason,
      });
      if (error) throw error;
    },
    onError: setError,
    onSuccess: () => setReason(''),
    onSettled: () => qc.invalidateQueries({ queryKey: ['security-settings', orgId] }),
  });
  return (
    <div
      className={cn(
        'mb-4 rounded-control border p-3 text-sm',
        enforced ? 'border-line' : 'border-attention bg-attention-tint',
      )}
    >
      <p className="font-semibold">
        {enforced
          ? 'MFA exigido nesta organização'
          : 'MFA NÃO exigido: qualquer papel entra só com senha'}
      </p>
      <p className="mt-1 text-muted">
        {enforced
          ? 'Administrador, gestor e responsável técnico só acessam com o autenticador; operações sensíveis pedem o código de todos.'
          : 'Operações sensíveis (garantia, alçadas, usuários, segurança) também não pedem o segundo fator. Quem quiser ainda pode cadastrar o autenticador em Conta → Segurança.'}
      </p>
      {can('security.manage') ? (
        <div className="mt-3 flex flex-col gap-2">
          {enforced ? (
            <TextAreaField
              label="Motivo para desligar"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          ) : null}
          <div>
            <Button
              size="sm"
              variant={enforced ? 'secondary' : 'primary'}
              disabled={set.isPending}
              onClick={() => {
                setError(null);
                set.mutate(!enforced);
              }}
            >
              {enforced ? 'Desligar a exigência de MFA' : 'Voltar a exigir MFA'}
            </Button>
          </div>
          {error ? <FormError error={error} /> : null}
        </div>
      ) : null}
    </div>
  );
}
