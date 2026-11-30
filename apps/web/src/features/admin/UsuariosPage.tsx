import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { TextField } from '@/components/ui/Field';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Page, PageHeader, Loading, ErrorState, FormError, tableClass } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { db, useOrg } from '@/lib/org';
import { useDepartments } from '@/features/protocolos/queries';

export function UsuariosPage() {
  const { orgId, can, userId } = useOrg();
  const [editing, setEditing] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const members = useQuery({
    queryKey: ['members', orgId],
    enabled: can('user.manage'),
    queryFn: async () => {
      const { data, error } = await db()
        .from('memberships')
        .select(
          'id, active, profile_id, profiles!memberships_profile_id_fkey(full_name, email), membership_roles(roles(code, name)), membership_departments(departments(name))',
        )
        .eq('organization_id', orgId)
        .order('created_at');
      if (error) throw error;
      return data ?? [];
    },
  });
  if (!can('user.manage')) {
    return (
      <Page>
        <PageHeader
          title="Usuários e permissões"
          description="Somente administradores gerenciam a equipe."
        />
      </Page>
    );
  }
  const current = members.data?.find((m) => m.id === editing);
  return (
    <Page>
      <PageHeader
        title="Usuários e permissões"
        description="Papéis definem o que cada pessoa pode fazer. Setores limitam quais protocolos o atendente vê."
        actions={
          <>
            <Link
              to="/usuarios/seguranca"
              className="inline-flex h-10 items-center gap-2 rounded-control border border-line px-3 text-sm font-medium hover:border-line-strong"
            >
              Segurança e MFA
            </Link>
            <Button variant="primary" onClick={() => setInviting(true)}>
              <Plus aria-hidden="true" className="size-4" /> Convidar pessoa
            </Button>
          </>
        }
      />
      {members.isLoading ? <Loading /> : null}
      {members.error ? <ErrorState error={members.error} /> : null}
      {members.data ? (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Pessoa</th>
                <th scope="col">Papéis</th>
                <th scope="col">Setores</th>
                <th scope="col">Acesso</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.data.map((m) => (
                <tr key={m.id}>
                  <td>
                    <span className="font-medium">{m.profiles?.full_name || 'Sem nome'}</span>
                    <span className="block text-xs text-muted">{m.profiles?.email}</span>
                  </td>
                  <td>
                    {m.membership_roles.map((r) => r.roles?.name).join(', ') || (
                      <span className="text-muted">Nenhum</span>
                    )}
                  </td>
                  <td className="text-muted">
                    {m.membership_departments.map((d) => d.departments?.name).join(', ') || 'Todos'}
                  </td>
                  <td className={m.active ? '' : 'text-critical'}>
                    {m.active ? 'Ativo' : 'Desativado'}
                  </td>
                  <td className="text-right">
                    <Button size="sm" onClick={() => setEditing(m.id)}>
                      {m.profile_id === userId ? 'Ver' : 'Editar'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {current ? (
        <MemberDialog
          key={current.id}
          membershipId={current.id}
          name={current.profiles?.full_name ?? ''}
          active={current.active}
          roleCodes={current.membership_roles.map((r) => r.roles?.code ?? '').filter(Boolean)}
          departmentNames={current.membership_departments.map((d) => d.departments?.name ?? '')}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <InviteDialog open={inviting} onOpenChange={setInviting} />
    </Page>
  );
}

/** Convite por e-mail via Edge Function invite-user (a chave de serviço nunca sai do servidor). */
function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const roles = useQuery({
    queryKey: ['roles'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await db()
        .from('roles')
        .select('code, name, description')
        .neq('code', 'cliente')
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const invite = useMutation({
    mutationFn: async (f: FormData) => {
      const { data, error } = await db().functions.invoke('invite-user', {
        body: {
          organization_id: orgId,
          email: String(f.get('email')),
          full_name: String(f.get('name')),
          role_codes: [String(f.get('role'))],
          department_ids: [],
          redirect_to: `${window.location.origin}/entrar`,
        },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error ?? 'ELB_INVITE_FAILED');
      }
      return data as { invited: boolean };
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['members', orgId] });
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) invite.reset();
      }}
      title="Convidar pessoa"
      description="A pessoa recebe um e-mail para definir a senha. Setores podem ser ajustados depois."
    >
      {invite.isSuccess ? (
        <div className="flex flex-col gap-4">
          <p role="status">
            {invite.data.invited
              ? 'Convite enviado.'
              : 'Essa pessoa já tinha conta e foi vinculada à organização.'}
          </p>
          <div className="flex justify-end">
            <Button onClick={() => onOpenChange(false)}>Fechar</Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            invite.mutate(new FormData(e.currentTarget));
          }}
          className="flex flex-col gap-4"
        >
          <FormError error={invite.error} />
          <TextField name="name" label="Nome completo" required minLength={2} />
          <TextField name="email" type="email" label="E-mail" required />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Papel
            <select
              name="role"
              required
              defaultValue="atendente"
              className="h-11 rounded-control border border-line-strong bg-surface px-3 font-normal"
            >
              {roles.data?.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" disabled={invite.isPending}>
              {invite.isPending ? 'Enviando…' : 'Enviar convite'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function MemberDialog(props: {
  membershipId: string;
  name: string;
  active: boolean;
  roleCodes: string[];
  departmentNames: string[];
  onClose: () => void;
}) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const departments = useDepartments();
  const roles = useQuery({
    queryKey: ['roles'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await db()
        .from('roles')
        .select('code, name, description')
        .neq('code', 'cliente')
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
  const [selectedRoles, setSelectedRoles] = useState<string[]>(props.roleCodes);
  const [selectedDepts, setSelectedDepts] = useState<string[] | null>(null);
  const deptIds =
    selectedDepts ??
    (departments.data ?? []).filter((d) => props.departmentNames.includes(d.name)).map((d) => d.id);

  const save = useMutation({
    mutationFn: async (active: boolean) => {
      const r1 = await db().rpc('member_set_roles', {
        p_membership: props.membershipId,
        p_role_codes: selectedRoles,
      });
      if (r1.error) throw r1.error;
      const r2 = await db().rpc('member_set_departments', {
        p_membership: props.membershipId,
        p_department_ids: deptIds,
      });
      if (r2.error) throw r2.error;
      if (active !== props.active) {
        const r3 = await db().rpc('member_set_active', {
          p_membership: props.membershipId,
          p_active: active,
        });
        if (r3.error) throw r3.error;
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['members', orgId] });
      props.onClose();
    },
  });
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && props.onClose()}
      title={props.name || 'Membro'}
      width="lg"
    >
      <div className="flex flex-col gap-5">
        <FormError error={save.error} />
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Papéis</legend>
          <div className="flex flex-col gap-2">
            {roles.data?.map((r) => (
              <label
                key={r.code}
                className="flex items-start gap-3 rounded-control border border-line p-3 text-sm"
              >
                <input
                  type="checkbox"
                  aria-label={r.name}
                  className="mt-1 size-4 accent-[var(--brand)]"
                  checked={selectedRoles.includes(r.code)}
                  onChange={() => setSelectedRoles((l) => toggle(l, r.code))}
                />
                <span>
                  <span className="font-medium">{r.name}</span>
                  <span className="block text-muted">{r.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Setores de atuação</legend>
          <p className="mb-2 text-xs text-muted">
            Usado por papéis que veem só os protocolos dos próprios setores (atendente).
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {departments.data?.map((d) => (
              <label key={d.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--brand)]"
                  checked={deptIds.includes(d.id)}
                  onChange={() => setSelectedDepts(toggle(deptIds, d.id))}
                />
                {d.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <Button
            variant={props.active ? 'danger' : 'secondary'}
            onClick={() => save.mutate(!props.active)}
            disabled={save.isPending}
          >
            {props.active ? 'Desativar acesso' : 'Reativar acesso'}
          </Button>
          <span className="flex gap-2">
            <Button variant="quiet" onClick={props.onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => save.mutate(props.active)}
              disabled={save.isPending}
            >
              Salvar
            </Button>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
