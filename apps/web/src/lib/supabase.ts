import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@elbratec/db-types';
import { env, isSupabaseConfigured } from './env';

/** Chave de sessão: a pessoa chegou por link de convite/recuperação e ainda precisa definir a senha. */
export const SET_PASSWORD_FLAG = 'elb.definir-senha';

// O link do e-mail (convite ou "esqueci minha senha") traz `type=invite|recovery` no fragmento da URL.
// Lido ANTES de o cliente consumir o fragmento para criar a sessão.
if (typeof window !== 'undefined' && /[#&]type=(invite|recovery)(&|$)/.test(window.location.hash)) {
  try {
    window.sessionStorage.setItem(SET_PASSWORD_FLAG, '1');
  } catch {
    /* navegação privada: a pessoa ainda pode usar "Esqueci minha senha" */
  }
}

/**
 * Cliente do navegador: usa SOMENTE a chave pública (publishable).
 * Toda autorização é imposta por RLS no banco. Nunca usar secret/service_role aqui.
 */
export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
