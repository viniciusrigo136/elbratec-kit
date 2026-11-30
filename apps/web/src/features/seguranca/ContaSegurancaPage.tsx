import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Trash2 } from 'lucide-react';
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
import { db, useOrg } from '@/lib/org';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';
import { EnrollForm } from './MfaScreens';
import { logSecurity, useAfterMfa, useMfaState, verifyCode } from './mfa';
import { EVENT_LABEL } from './labels';

/** Segurança da própria conta: autenticadores, verificação da sessão e histórico de acessos. */
export function ContaSegurancaPage() {
  const { userId } = useOrg();
  const mfa = useMfaState();
  const after = useAfterMfa();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [code, setCode] = useState('');
  const events = useQuery({
    queryKey: ['my-security-events', userId],
    queryFn: async () => {
      const { data, error: e } = await db()
        .from('security_events')
        .select('id, event_type, source, ip, created_at')
        .eq('profile_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (e) throw e;
      return data ?? [];
    },
  });

  return (
    <Page>
      <PageHeader
        title="Segurança da conta"
        description="Verificação em duas etapas com aplicativo autenticador. Recomendado cadastrar um segundo autenticador (outro celular) como reserva."
      />
      {mfa.isLoading ? <Loading /> : null}
      {mfa.error ? <ErrorState error={mfa.error} onRetry={() => mfa.refetch()} /> : null}
      {mfa.data ? (
        <div className="mt-6 flex flex-col gap-6">
          <Panel title="Autenticadores">
            <p className="mb-3 text-sm">
              Sessão atual:{' '}
              {mfa.data.current === 'aal2' ? (
                <strong className="text-brand">verificada em duas etapas</strong>
              ) : (
                <strong className="text-attention">só com senha</strong>
              )}
            </p>
            {mfa.data.verified.length === 0 ? (
              <p className="text-sm text-muted">Nenhum autenticador cadastrado.</p>
            ) : null}
            <ul className="flex flex-col gap-2">
              {mfa.data.verified.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-wrap items-center gap-2 rounded-control bg-sunken px-3 py-2 text-sm"
                >
                  <ShieldCheck aria-hidden="true" className="size-4 text-brand" />
                  <span className="font-medium">{f.friendly_name ?? 'Autenticador'}</span>
                  <span className="text-muted">desde {formatDateTime(f.created_at)}</span>
                  <Button
                    size="sm"
                    variant="quiet"
                    className="ml-auto"
                    aria-label={`Remover ${f.friendly_name ?? 'autenticador'}`}
                    disabled={mfa.data!.current !== 'aal2'}
                    title={
                      mfa.data!.current !== 'aal2'
                        ? 'Confirme a sessão com o código antes de remover'
                        : undefined
                    }
                    onClick={async () => {
                      setError(null);
                      const { error: e } = await supabase!.auth.mfa.unenroll({ factorId: f.id });
                      if (e) return setError(e);
                      await logSecurity('mfa_fator_removido', f.friendly_name ?? undefined);
                      await after();
                    }}
                  >
                    <Trash2 aria-hidden="true" className="size-4" /> Remover
                  </Button>
                </li>
              ))}
            </ul>
            {mfa.data.verified.length && mfa.data.current !== 'aal2' ? (
              <form
                className="mt-3 flex flex-wrap items-end gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    await verifyCode(mfa.data!.verified[0]!.id, code);
                    setCode('');
                    await after();
                  } catch (err) {
                    setError(err);
                  }
                }}
              >
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">Confirmar sessão (operações sensíveis)</span>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="Código de 6 dígitos"
                    className="h-10 rounded-control border border-line-strong bg-surface px-3"
                  />
                </label>
                <Button type="submit" variant="primary">
                  Confirmar
                </Button>
              </form>
            ) : null}
            <FormError error={error} />
            <div className="mt-4">
              {adding ? (
                <EnrollForm
                  label={
                    mfa.data.verified.length ? 'Autenticador reserva' : 'Autenticador principal'
                  }
                  onDone={() => setAdding(false)}
                />
              ) : (
                <Button
                  variant="secondary"
                  disabled={mfa.data.verified.length > 0 && mfa.data.current !== 'aal2'}
                  onClick={() => setAdding(true)}
                >
                  {mfa.data.verified.length
                    ? 'Cadastrar autenticador reserva'
                    : 'Ativar verificação em duas etapas'}
                </Button>
              )}
            </div>
          </Panel>
          <Panel title="Acessos e eventos recentes">
            {events.isLoading ? <Loading /> : null}
            {events.data?.length === 0 ? (
              <p className="text-sm text-muted">Nenhum evento registrado.</p>
            ) : null}
            {events.data?.length ? (
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th>Quando</th>
                    <th>Evento</th>
                    <th>Origem (IP)</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((e) => (
                    <tr key={e.id}>
                      <td className="tabular">{formatDateTime(e.created_at)}</td>
                      <td>{EVENT_LABEL[e.event_type] ?? e.event_type}</td>
                      <td className="tabular text-muted">{(e.ip as string | null) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </Panel>
        </div>
      ) : null}
    </Page>
  );
}
