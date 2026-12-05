import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { SET_PASSWORD_FLAG, supabase } from '@/lib/supabase';

type SessionState =
  | { status: 'not_configured' }
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; session: Session };

const SessionContext = createContext<SessionState>({ status: 'loading' });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(() =>
    supabase ? { status: 'loading' } : { status: 'not_configured' },
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setState(
        data.session ? { status: 'signed_in', session: data.session } : { status: 'signed_out' },
      );
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        try {
          window.sessionStorage.setItem(SET_PASSWORD_FLAG, '1');
        } catch {
          /* sem armazenamento: segue sem a tela de nova senha */
        }
      }
      setState(session ? { status: 'signed_in', session } : { status: 'signed_out' });
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

/** A pessoa entrou por link de convite/recuperação e ainda não definiu a senha nesta sessão do navegador. */
export function needsPassword(): boolean {
  try {
    return window.sessionStorage.getItem(SET_PASSWORD_FLAG) === '1';
  } catch {
    return false;
  }
}
