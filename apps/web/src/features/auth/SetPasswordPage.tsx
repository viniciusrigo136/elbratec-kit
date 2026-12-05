import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Wordmark } from '@/app/layout/Wordmark';
import { SET_PASSWORD_FLAG, supabase } from '@/lib/supabase';

/** Mesma regra configurada no Supabase Auth: 10+ caracteres, com minúscula, maiúscula e número. */
export function passwordProblems(p: string): string[] {
  const out: string[] = [];
  if (p.length < 10) out.push('ter pelo menos 10 caracteres');
  if (!/[a-z]/.test(p)) out.push('ter uma letra minúscula');
  if (!/[A-Z]/.test(p)) out.push('ter uma letra maiúscula');
  if (!/[0-9]/.test(p)) out.push('ter um número');
  return out;
}

const ERRORS: Record<string, string> = {
  weak_password:
    'Senha fraca para as regras do servidor. Use 10+ caracteres com maiúscula, minúscula e número.',
  same_password: 'A nova senha precisa ser diferente da anterior.',
};

/**
 * Primeira senha (convite) ou nova senha (recuperação). Aparece antes de qualquer tela interna;
 * em seguida o sistema pede o cadastro do autenticador para os papéis com MFA obrigatório.
 */
export function SetPasswordPage({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const problems = passwordProblems(password);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (problems.length) return setError(`A senha precisa ${problems.join(', ')}.`);
    if (password !== confirm) return setError('As duas senhas não são iguais.');
    setPending(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (err) {
      setError(
        ERRORS[err.code ?? ''] ??
          'Não foi possível salvar a senha. Peça um novo link e tente de novo.',
      );
      return;
    }
    try {
      window.sessionStorage.removeItem(SET_PASSWORD_FLAG);
    } catch {
      /* nada a limpar */
    }
    onDone();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-10">
          <Wordmark />
        </div>
        <h1 className="text-2xl font-semibold">Defina sua senha</h1>
        <p className="mt-1 text-sm text-muted">
          Use pelo menos 10 caracteres, com letra minúscula, maiúscula e número. Depois, o sistema
          pede o cadastro do aplicativo autenticador.
        </p>
        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Nova senha
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-11 rounded-control border border-line-strong bg-surface px-3 text-base font-normal"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Repita a senha
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              className="h-11 rounded-control border border-line-strong bg-surface px-3 text-base font-normal"
            />
          </label>
          {password && problems.length ? (
            <p className="text-xs text-muted">Falta: {problems.join(', ')}.</p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-critical">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" disabled={pending}>
            {pending ? 'Salvando…' : 'Salvar senha'}
          </Button>
        </form>
      </div>
    </main>
  );
}
