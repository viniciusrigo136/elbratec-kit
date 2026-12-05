import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { brand } from '@elbratec/brand';
import { Button } from '@/components/ui/Button';
import { Wordmark } from '@/app/layout/Wordmark';
import { supabase } from '@/lib/supabase';
import { useSession } from './session';

const ERRORS: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos. Confira e tente de novo.',
  email_not_confirmed: 'Seu e-mail ainda não foi confirmado. Use o link do convite.',
};

export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return;
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({
      email: String(form.get('email') ?? ''),
      password: String(form.get('password') ?? ''),
    });
    setPending(false);
    if (err) {
      setError(
        ERRORS[err.code ?? ''] ?? 'Não foi possível entrar agora. Tente novamente em instantes.',
      );
      return;
    }
    navigate({ to: '/dashboard' });
  }

  async function onForgot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return;
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    if (!email) return;
    setPending(true);
    setError(null);
    // A resposta é a mesma exista ou não a conta (não revela quem tem acesso)
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/entrar`,
    });
    setPending(false);
    setSent(true);
  }

  const notConfigured = session.status === 'not_configured';
  // Chegou pelo link do e-mail (convite/recuperação) ou já tem sessão: segue para o sistema
  if (session.status === 'signed_in') return <Navigate to="/dashboard" />;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <section className="hidden flex-col justify-between bg-nav p-12 text-nav-text lg:flex">
        <Wordmark tone="onBrand" />
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold" style={{ fontStretch: '80%' }}>
            Cada atendimento vira histórico do equipamento.
          </h1>
          <p className="mt-4 text-nav-muted">
            Conversas, protocolos, evidências e decisões de pós-venda em um só lugar, do primeiro
            contato ao parecer técnico.
          </p>
        </div>
        <p className="text-sm text-nav-muted">{brand.legalName}</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Wordmark />
          </div>
          <h2 className="text-2xl font-semibold">Entrar na central</h2>
          <p className="mt-1 text-sm text-muted">Acesso da equipe Elbratec, por convite.</p>

          {notConfigured ? (
            <div
              role="status"
              className="mt-6 rounded-control border border-attention bg-attention-tint p-4 text-sm"
            >
              <p className="font-semibold">Supabase não configurado neste ambiente.</p>
              <p className="mt-1 text-muted">
                Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY em .env.local (veja
                .env.example) e reinicie o servidor.
              </p>
            </div>
          ) : null}

          {forgot ? (
            <form onSubmit={onForgot} className="mt-6 flex flex-col gap-4" noValidate>
              <p className="text-sm text-muted">
                Informe o e-mail da sua conta. Se ele estiver cadastrado, enviamos um link para
                definir uma nova senha.
              </p>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                E-mail
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="h-11 rounded-control border border-line-strong bg-surface px-3 text-base font-normal"
                />
              </label>
              {sent ? (
                <p role="status" className="text-sm text-brand">
                  Se o e-mail estiver cadastrado, o link chega em alguns minutos. Confira também o
                  spam.
                </p>
              ) : null}
              <Button type="submit" variant="primary" size="lg" disabled={pending || sent}>
                {pending ? 'Enviando…' : 'Enviar link'}
              </Button>
              <button
                type="button"
                className="text-sm text-muted underline underline-offset-4"
                onClick={() => {
                  setForgot(false);
                  setSent(false);
                }}
              >
                Voltar para a entrada
              </button>
            </form>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4" noValidate>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                E-mail
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={notConfigured}
                  className="h-11 rounded-control border border-line-strong bg-surface px-3 text-base font-normal"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Senha
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={notConfigured}
                  className="h-11 rounded-control border border-line-strong bg-surface px-3 text-base font-normal"
                />
              </label>
              {error ? (
                <p role="alert" className="text-sm text-critical">
                  {error}
                </p>
              ) : null}
              <Button type="submit" variant="primary" size="lg" disabled={notConfigured || pending}>
                {pending ? 'Entrando…' : 'Entrar'}
              </Button>
            </form>
          )}
          {!forgot ? (
            <button
              type="button"
              className="mt-4 text-sm text-muted underline underline-offset-4"
              disabled={notConfigured}
              onClick={() => setForgot(true)}
            >
              Esqueci minha senha
            </button>
          ) : null}
        </div>
      </section>
    </main>
  );
}
