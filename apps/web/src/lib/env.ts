import { z } from 'zod';

const schema = z.object({
  VITE_SUPABASE_URL: z.string().url().optional(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  VITE_APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
});

const parsed = schema.safeParse(import.meta.env);

export const env = parsed.success ? parsed.data : schema.parse({});

/** Supabase só é considerado configurado com URL e chave pública válidas. */
export const isSupabaseConfigured = Boolean(
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

/** Vitrine de design com dados de demonstração: nunca em produção. */
export const isDesignPreviewEnabled = env.VITE_APP_ENV !== 'production';
