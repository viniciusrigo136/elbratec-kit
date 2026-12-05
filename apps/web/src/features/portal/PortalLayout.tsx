import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Outlet } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Paperclip, SendHorizontal } from 'lucide-react';
import { TICKET_STATUS_LABEL, type TicketStatus } from '@elbratec/shared';
import { Wordmark } from '@/app/layout/Wordmark';
import { ThemeMenu } from '@/app/layout/ThemeMenu';
import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { ErrorState, FormError, Loading } from '@/components/ui/Page';
import { Plate } from '@/components/ui/Plate';
import { cn } from '@/lib/cn';
import { formatDateTime, formatTime } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { EnrollForm } from '@/features/seguranca/MfaScreens';
import { useAfterMfa, useMfaState, verifyCode } from '@/features/seguranca/mfa';

/** Portal do cliente: layout próprio, pensado primeiro para o navegador do celular. */
export function PortalLayout() {
  const session = useSession();
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="flex h-14 items-center justify-between border-b border-line px-4">
        <Wordmark compact />
        <div className="flex items-center gap-1">
          <ThemeMenu />
          {session.status === 'signed_in' ? (
            <Button variant="quiet" size="sm" onClick={() => void supabase?.auth.signOut()}>
              <LogOut aria-hidden="true" className="size-4" /> Sair
            </Button>
          ) : null}
        </div>
      </header>
      <main id="conteudo" className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

export function PortalHome() {
  const session = useSession();
  if (session.status === 'loading') return <Loading />;
  if (session.status === 'not_configured')
    return <p className="text-muted">O portal ainda não está conectado ao servidor.</p>;
  if (session.status === 'signed_out') return <PortalLogin />;
  return <PortalSignedIn userId={session.session.user.id} />;
}

/** Entrada por código enviado ao e-mail cadastrado (identidade nível 2), com senha como alternativa. */
function PortalLogin() {
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setPending(true);
    setError(null);
    // shouldCreateUser: false — o portal não cria contas; o cadastro é feito pela equipe Elbratec
    const { error: err } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    setPending(false);
    // Mesma resposta para e-mail cadastrado ou não (não revela quem é cliente)
    if (err && err.status !== 400 && err.code !== 'otp_disabled' && err.code !== 'user_not_found')
      setError('Não foi possível enviar o código agora. Tente de novo em instantes.');
    else setStep('code');
  }

  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return;
    const token = String(new FormData(e.currentTarget).get('code') ?? '').replace(/\D/g, '');
    setPending(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    setPending(false);
    if (err) setError('Código inválido ou vencido. Peça um novo código.');
  }

  async function withPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({
      email: String(f.get('email') ?? ''),
      password: String(f.get('password') ?? ''),
    });
    setPending(false);
    if (err) setError('E-mail ou senha incorretos.');
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Portal do cliente</h1>
        <p className="mt-1 text-muted">
          Acompanhe seus protocolos e fale com a equipe Elbratec. Use o e-mail cadastrado no seu
          atendimento.
        </p>
      </div>

      {step === 'email' ? (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <TextField
            name="email"
            type="email"
            label="E-mail"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button variant="primary" type="submit" disabled={pending}>
            {pending ? 'Enviando' : 'Receber código por e-mail'}
          </Button>
          <button
            type="button"
            className="self-start text-sm text-muted underline-offset-4 hover:underline"
            onClick={() => setStep('password')}
          >
            Entrar com senha
          </button>
        </form>
      ) : null}

      {step === 'code' ? (
        <form onSubmit={verify} className="flex flex-col gap-4">
          <p className="text-sm">
            Se <strong>{email}</strong> estiver cadastrado, você recebe um código de 6 dígitos em
            alguns instantes.
          </p>
          <TextField
            name="code"
            label="Código"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            minLength={6}
            maxLength={8}
          />
          <Button variant="primary" type="submit" disabled={pending}>
            {pending ? 'Conferindo' : 'Entrar'}
          </Button>
          <button
            type="button"
            className="self-start text-sm text-muted underline-offset-4 hover:underline"
            onClick={() => setStep('email')}
          >
            Usar outro e-mail
          </button>
        </form>
      ) : null}

      {step === 'password' ? (
        <form onSubmit={withPassword} className="flex flex-col gap-4">
          <TextField name="email" type="email" label="E-mail" autoComplete="email" required />
          <TextField
            name="password"
            type="password"
            label="Senha"
            autoComplete="current-password"
            required
          />
          <Button variant="primary" type="submit" disabled={pending}>
            {pending ? 'Entrando' : 'Entrar'}
          </Button>
          <button
            type="button"
            className="self-start text-sm text-muted underline-offset-4 hover:underline"
            onClick={() => setStep('email')}
          >
            Receber código por e-mail
          </button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function usePortalData(userId: string) {
  return useQuery({
    queryKey: ['portal', userId],
    queryFn: async () => {
      const [memberships, tickets, conversation, requests, feedback] = await Promise.all([
        supabase!
          .from('customer_memberships')
          .select('customers(legal_name, trade_name)')
          .eq('profile_id', userId),
        supabase!
          .from('tickets')
          .select('id, protocol_number, title, status, updated_at')
          .order('updated_at', { ascending: false })
          .limit(30),
        supabase!
          .from('conversations')
          .select('id')
          .eq('channel', 'portal')
          .eq('external_ref', userId)
          .eq('status', 'aberta')
          .maybeSingle(),
        // Pendências de evidência dos protocolos do cliente (o banco filtra pelo vínculo)
        supabase!
          .from('evidence_requests')
          .select('id, ticket_id, reason, evidence_types(name, guidance)')
          .eq('status', 'aberta'),
        supabase!.from('customer_feedback').select('ticket_id, score'),
      ]);
      if (memberships.error) throw memberships.error;
      if (tickets.error) throw tickets.error;
      if (conversation.error) throw conversation.error;
      if (requests.error) throw requests.error;
      if (feedback.error) throw feedback.error;
      return {
        customers: (memberships.data ?? [])
          .map((m) => m.customers?.trade_name || m.customers?.legal_name)
          .filter(Boolean),
        tickets: tickets.data ?? [],
        conversationId: conversation.data?.id ?? null,
        requests: requests.data ?? [],
        rated: new Map((feedback.data ?? []).map((f) => [f.ticket_id, f.score])),
      };
    },
  });
}

function PortalSignedIn({ userId }: { userId: string }) {
  const mfa = useMfaState();
  // Cliente que ativou o autenticador confirma o código a cada entrada (MFA opcional para clientes)
  if (mfa.data && mfa.data.next === 'aal2' && mfa.data.current !== 'aal2')
    return <PortalMfaChallenge factorId={mfa.data.verified[0]?.id ?? ''} />;
  return <PortalContent userId={userId} />;
}

function PortalMfaChallenge({ factorId }: { factorId: string }) {
  const after = useAfterMfa();
  const [error, setError] = useState<unknown>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError(null);
        try {
          await verifyCode(factorId, String(new FormData(e.currentTarget).get('code')));
          await after();
        } catch (err) {
          setError(err);
        }
      }}
    >
      <h1 className="text-2xl font-semibold">Confirme com o autenticador</h1>
      <TextField
        name="code"
        label="Código de 6 dígitos"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        minLength={6}
        maxLength={6}
      />
      <Button variant="primary" type="submit">
        Confirmar
      </Button>
      <FormError error={error} />
    </form>
  );
}

function PortalSecurity() {
  const mfa = useMfaState();
  const [open, setOpen] = useState(false);
  if (!mfa.data) return null;
  return (
    <section
      aria-labelledby="seguranca-conta"
      className="flex flex-col gap-2 border-t border-line pt-4"
    >
      <h2 id="seguranca-conta" className="text-lg font-semibold">
        Segurança da conta
      </h2>
      {mfa.data.verified.length ? (
        <p className="text-sm text-brand">Verificação em duas etapas ativa.</p>
      ) : open ? (
        <EnrollForm onDone={() => setOpen(false)} />
      ) : (
        <>
          <p className="text-sm text-muted">
            Opcional: proteja sua conta com um código do aplicativo autenticador além da senha.
          </p>
          <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
            Ativar verificação em duas etapas
          </Button>
        </>
      )}
    </section>
  );
}

function PortalContent({ userId }: { userId: string }) {
  const data = usePortalData(userId);
  if (data.isLoading) return <Loading />;
  if (data.error) return <ErrorState error={data.error} onRetry={() => data.refetch()} />;
  const d = data.data!;
  if (d.customers.length === 0)
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Acesso sem cadastro de cliente</h1>
        <p className="text-muted">
          Este acesso não está vinculado a um cliente Elbratec. Fale com a equipe pelo WhatsApp para
          vincular o seu cadastro.
        </p>
      </div>
    );
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{d.customers.join(', ')}</h1>
        <p className="text-sm text-muted">Sessão verificada pelo portal.</p>
      </div>
      <section aria-labelledby="meus-protocolos">
        <h2 id="meus-protocolos" className="mb-2 text-lg font-semibold">
          Meus protocolos
        </h2>
        {d.tickets.length === 0 ? (
          <p className="text-sm text-muted">Nenhum protocolo ainda.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-panel border border-line">
            {d.tickets.map((t) => (
              <li key={t.id} className="flex flex-col gap-1.5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Plate value={t.protocol_number} label="Protocolo" size="sm" />
                  <span className="text-sm font-medium">
                    {TICKET_STATUS_LABEL[t.status as TicketStatus] ?? t.status}
                  </span>
                </div>
                <p className="text-sm">{t.title}</p>
                <p className="tabular text-xs text-muted">
                  Atualizado em {formatDateTime(t.updated_at)}
                </p>
                {d.requests
                  .filter((r) => r.ticket_id === t.id)
                  .map((r) => (
                    <p key={r.id} className="rounded-control bg-attention-tint px-3 py-2 text-sm">
                      <strong>Pendente: {r.evidence_types?.name}</strong>
                      <span className="block text-muted">
                        {r.evidence_types?.guidance ?? r.reason}
                      </span>
                    </p>
                  ))}
                {['resolvido', 'encerrado'].includes(t.status) ? (
                  <PortalFeedback ticketId={t.id} score={d.rated.get(t.id)} />
                ) : null}
                {t.status !== 'encerrado' ? <PortalUpload ticketId={t.id} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <PortalChat userId={userId} conversationId={d.conversationId} />
      <PortalSecurity />
    </div>
  );
}

function PortalChat({ userId, conversationId }: { userId: string; conversationId: string | null }) {
  const qc = useQueryClient();
  const endRef = useRef<HTMLDivElement>(null);
  const messages = useQuery({
    queryKey: ['portal-messages', conversationId],
    enabled: Boolean(conversationId),
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('messages')
        .select('id, author_kind, body, status, created_at')
        .eq('conversation_id', conversationId!)
        .order('created_at')
        .limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!supabase || !conversationId) return;
    const ch = supabase
      .channel(`portal-${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => void qc.invalidateQueries({ queryKey: ['portal-messages', conversationId] }),
      )
      .subscribe();
    return () => void supabase?.removeChannel(ch);
  }, [conversationId, qc]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.data?.length]);

  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase!.rpc('portal_send_message', { p_body: body });
      if (error) throw error;
    },
    onSuccess: () => {
      setText('');
      void qc.invalidateQueries({ queryKey: ['portal', userId] });
      void qc.invalidateQueries({ queryKey: ['portal-messages'] });
    },
  });

  // Mensagens geradas pelo sistema para a equipe (ex.: avisos internos) não são do cliente
  const visible = (messages.data ?? []).filter(
    (m) => m.status !== 'failed' || m.author_kind === 'customer',
  );

  return (
    <section aria-labelledby="fale-conosco" className="flex flex-col gap-3">
      <h2 id="fale-conosco" className="text-lg font-semibold">
        Fale com a Elbratec
      </h2>
      <ol
        aria-label="Mensagens"
        className="flex max-h-[50dvh] min-h-32 flex-col gap-2 overflow-y-auto rounded-panel bg-sunken p-3"
      >
        {!conversationId || visible.length === 0 ? (
          <li className="text-sm text-muted">
            Escreva sua dúvida ou relato. Em caso de cheiro de queimado, fumaça, faísca ou choque,
            desligue o disjuntor e não toque no equipamento.
          </li>
        ) : null}
        {visible.map((m) => {
          const mine = m.author_kind === 'customer';
          return (
            <li
              key={m.id}
              className={cn(
                'flex max-w-[85%] flex-col gap-0.5',
                mine ? 'self-end items-end' : 'self-start',
              )}
            >
              {!mine ? (
                <span className="text-xs text-muted">
                  {m.author_kind === 'ai' ? 'Assistente virtual Elbratec' : 'Equipe Elbratec'}
                </span>
              ) : null}
              <p
                className={cn(
                  'whitespace-pre-wrap rounded-panel px-3 py-2 text-[15px]',
                  mine ? 'bg-ink text-surface' : 'bg-surface',
                )}
              >
                {m.body}
              </p>
              <span className="tabular text-xs text-faint">{formatTime(m.created_at)}</span>
            </li>
          );
        })}
        <div ref={endRef} />
      </ol>
      <form
        aria-label="Enviar mensagem"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate(text.trim());
        }}
      >
        <label className="flex-1">
          <span className="sr-only">Mensagem</span>
          <textarea
            rows={2}
            value={text}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escreva sua mensagem"
            className="block w-full resize-y rounded-control border border-line bg-surface px-3 py-2 text-[15px] placeholder:text-faint"
          />
        </label>
        <Button variant="primary" type="submit" disabled={send.isPending || !text.trim()}>
          <SendHorizontal aria-hidden="true" className="size-4" /> Enviar
        </Button>
      </form>
      <FormError error={send.error} />
    </section>
  );
}

/** Envio de evidência pelo cliente: registra no banco (caminho do servidor), envia ao Storage privado e confirma. */
function PortalUpload({ ticketId }: { ticketId: string }) {
  const [state, setState] = useState<
    { kind: 'idle' | 'sending' | 'ok' } | { kind: 'error'; error: unknown }
  >({
    kind: 'idle',
  });
  const inputRef = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    if (!supabase) return;
    setState({ kind: 'sending' });
    try {
      const { data, error } = await supabase.rpc('portal_attachment_register', {
        p_ticket: ticketId,
        p_file_name: file.name,
        p_mime_type: file.type || 'application/octet-stream',
        p_size_bytes: file.size,
      });
      if (error) throw error;
      const row = data?.[0];
      if (!row) throw new Error('ELB_INVALID_INPUT');
      const { error: upErr } = await supabase.storage
        .from(row.bucket)
        .upload(row.storage_path, file, { contentType: file.type, upsert: false });
      const { error: confErr } = await supabase.rpc('attachment_confirm', {
        p_attachment: row.attachment_id,
        p_ok: !upErr,
      });
      if (upErr) throw upErr;
      if (confErr) throw confErr;
      setState({ kind: 'ok' });
    } catch (err) {
      setState({ kind: 'error', error: err });
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-control border border-line px-3 text-sm font-medium hover:border-line-strong focus-within:outline-2 focus-within:outline-brand">
        <Paperclip aria-hidden="true" className="size-4" />
        {state.kind === 'sending' ? 'Enviando arquivo' : 'Enviar foto ou arquivo'}
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept="image/*,video/*,application/pdf"
          disabled={state.kind === 'sending'}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />
      </label>
      {state.kind === 'ok' ? (
        <p role="status" className="text-xs text-brand">
          Arquivo recebido. A equipe vai analisar.
        </p>
      ) : null}
      {state.kind === 'error' ? (
        <p role="alert" className="text-xs text-critical">
          {errorMessage(state.error)}
        </p>
      ) : null}
    </div>
  );
}

/** Avaliação do atendimento (CSAT 1 a 5) depois de resolvido; uma vez por protocolo. */
function PortalFeedback({ ticketId, score }: { ticketId: string; score: number | undefined }) {
  const qc = useQueryClient();
  const [value, setValue] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<unknown>(null);
  if (score)
    return (
      <p className="text-sm text-muted">
        Obrigado! Você avaliou este atendimento com nota {score} de 5.
      </p>
    );
  return (
    <form
      className="flex flex-col gap-2 rounded-control bg-sunken p-3"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        if (!value) return;
        setError(null);
        const { error: err } = await supabase!.rpc('portal_feedback_submit', {
          p_ticket: ticketId,
          p_score: value,
          p_comment: comment || undefined,
        });
        if (err) return setError(err);
        void qc.invalidateQueries({ queryKey: ['portal'] });
      }}
    >
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="mb-1 text-sm font-medium">
          Como foi o atendimento? (1 = ruim, 5 = ótimo)
        </legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="flex items-center gap-1 text-sm">
            <input
              type="radio"
              name={`nota-${ticketId}`}
              value={n}
              className="size-4"
              onChange={() => setValue(n)}
            />
            {n}
          </label>
        ))}
      </fieldset>
      <TextField
        label="Comentário (opcional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <FormError error={error} />
      <Button type="submit" size="sm" variant="primary" disabled={!value}>
        Enviar avaliação
      </Button>
    </form>
  );
}
