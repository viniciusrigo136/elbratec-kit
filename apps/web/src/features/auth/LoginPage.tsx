import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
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

  const notConfigured = session.status === 'not_configured';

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
        </div>
      </section>
    </main>
  );
}
