import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { TextField, TextAreaField } from '@/components/ui/Field';
import { FormError } from '@/components/ui/Page';
import { Wordmark } from '@/app/layout/Wordmark';
import { logSecurity, useAfterMfa, useMfaState, verifyCode } from './mfa';

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-12">
      <Wordmark />
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
      <button
        type="button"
        className="self-start text-sm text-muted underline-offset-4 hover:underline"
        onClick={async () => {
          await logSecurity('logout');
          await supabase?.auth.signOut();
        }}
      >
        Sair
      </button>
    </main>
  );
}

/** Seu papel exige verificação em duas etapas: sem ela o servidor não libera nenhum dado. */
export function MfaRequiredScreen({ recoveryPending }: { recoveryPending: boolean }) {
  const state = useMfaState();
  if (state.isLoading)
    return (
      <Frame title="Verificação em duas etapas">
        <p className="text-muted">Carregando…</p>
      </Frame>
    );
  if (state.error)
    return (
      <Frame title="Verificação em duas etapas">
        <FormError error={state.error} />
      </Frame>
    );
  return state.data!.verified.length ? (
    <ChallengeScreen factorId={state.data!.verified[0]!.id} recoveryPending={recoveryPending} />
  ) : (
    <Frame title="Ative a verificação em duas etapas">
      <p className="text-muted">
        Seu perfil tem acesso a dados e decisões sensíveis. Para continuar, cadastre um aplicativo
        autenticador (Google Authenticator, Microsoft Authenticator, 1Password, Authy ou outro
        compatível com TOTP).
      </p>
      <EnrollForm />
    </Frame>
  );
}

function ChallengeScreen({
  factorId,
  recoveryPending,
}: {
  factorId: string;
  recoveryPending: boolean;
}) {
  const after = useAfterMfa();
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [lost, setLost] = useState(false);
  return (
    <Frame title="Confirme com o autenticador">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          try {
            await verifyCode(factorId, String(new FormData(e.currentTarget).get('code')));
            await after();
          } catch (err) {
            setError(err);
          } finally {
            setPending(false);
          }
        }}
      >
        <TextField
          name="code"
          label="Código de 6 dígitos"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          minLength={6}
          maxLength={6}
        />
        <Button variant="primary" type="submit" disabled={pending}>
          <ShieldCheck aria-hidden="true" className="size-4" />{' '}
          {pending ? 'Conferindo' : 'Confirmar'}
        </Button>
        <FormError error={error} />
      </form>
      {recoveryPending ? (
        <p role="status" className="rounded-control bg-attention-tint px-3 py-2 text-sm">
          Seu pedido de recuperação está aguardando aprovação de um administrador. Ele vai confirmar
          sua identidade por outro meio antes de liberar.
        </p>
      ) : lost ? (
        <RecoveryRequest />
      ) : (
        <button
          type="button"
          className="self-start text-sm text-muted underline-offset-4 hover:underline"
          onClick={() => setLost(true)}
        >
          Perdi o acesso ao autenticador
        </button>
      )}
    </Frame>
  );
}

function RecoveryRequest() {
  const after = useAfterMfa();
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  if (done)
    return (
      <p role="status" className="rounded-control bg-brand-tint px-3 py-2 text-sm">
        Pedido enviado. Um administrador vai confirmar sua identidade por telefone ou vídeo antes de
        liberar. Por segurança, a liberação exige uma segunda pessoa.
      </p>
    );
  return (
    <form
      className="flex flex-col gap-3 rounded-panel border border-line p-4"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError(null);
        const { error: err } = await supabase!.rpc('mfa_recovery_request_self', {
          p_reason: String(new FormData(e.currentTarget).get('reason')),
        });
        if (err) return setError(err);
        setDone(true);
        await after();
      }}
    >
      <TextAreaField
        name="reason"
        label="O que aconteceu?"
        required
        minLength={5}
        rows={2}
        hint="Ex.: troquei de celular, perdi o aparelho."
      />
      <Button type="submit" variant="secondary">
        Pedir recuperação de acesso
      </Button>
      <FormError error={error} />
    </form>
  );
}

/** Cadastro de autenticador: QR code + código de confirmação (o fator só vale depois de verificado). */
export function EnrollForm({
  onDone,
  label = 'Autenticador principal',
}: {
  onDone?: () => void;
  label?: string;
}) {
  const after = useAfterMfa();
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      // Fatores não confirmados de tentativas anteriores são descartados antes de criar outro
      const { data: list } = await supabase!.auth.mfa.listFactors();
      for (const f of list?.all ?? [])
        if (f.factor_type === 'totp' && f.status === 'unverified')
          await supabase!.auth.mfa.unenroll({ factorId: f.id });
      const { data, error: err } = await supabase!.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `${label} ${new Date().toLocaleDateString('pt-BR')} ${Math.random().toString(36).slice(2, 6)}`,
        issuer: 'Elbratec Pós-Venda',
      });
      if (!active) return;
      if (err) setError(err);
      else setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
    return () => {
      active = false;
    };
  }, [label]);

  if (error && !enroll) return <FormError error={error} />;
  if (!enroll) return <p className="text-sm text-muted">Gerando QR code…</p>;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        try {
          await verifyCode(enroll.id, String(new FormData(e.currentTarget).get('code')));
          await logSecurity('mfa_inscrito', label);
          await after();
          onDone?.();
        } catch (err) {
          setError(err);
        } finally {
          setPending(false);
        }
      }}
    >
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Abra o aplicativo autenticador e escaneie o QR code.</li>
        <li>Se não puder escanear, digite a chave manualmente.</li>
        <li>Informe o código de 6 dígitos que aparecer.</li>
      </ol>
      <img
        src={enroll.qr}
        alt="QR code para o aplicativo autenticador"
        className="size-48 self-center rounded-control bg-white p-2"
      />
      <p className="flex items-center gap-2 text-xs text-muted">
        <KeyRound aria-hidden="true" className="size-4" /> Chave:{' '}
        <code className="tabular select-all break-all text-ink">{enroll.secret}</code>
      </p>
      <TextField
        name="code"
        label="Código de 6 dígitos"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        minLength={6}
        maxLength={6}
      />
      <Button variant="primary" type="submit" disabled={pending}>
        {pending ? 'Conferindo' : 'Ativar'}
      </Button>
      <FormError error={error} />
    </form>
  );
}
