import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@elbratec/db-types';
import { env, isSupabaseConfigured } from './env';

/**
 * Cliente do navegador: usa SOMENTE a chave pública (publishable).
 * Toda autorização é imposta por RLS no banco. Nunca usar secret/service_role aqui.
 */
export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
