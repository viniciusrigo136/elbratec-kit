import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useSession } from '@/features/auth/session';
import { MfaRequiredScreen } from '@/features/seguranca/MfaScreens';

interface OrgContextValue {
  orgId: string;
  orgName: string;
  isDemo: boolean;
  userId: string;
  permissions: ReadonlySet<string>;
  can: (permission: string) => boolean;
}

const OrgContext = createContext<OrgContextValue | null>(null);

/** Organização ativa do usuário e suas permissões efetivas (a interface só esconde; o banco impõe). */
export function OrgProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const session = useSession();
  const userId = session.status === 'signed_in' ? session.session.user.id : null;

  const membership = useQuery({
    queryKey: ['membership', userId],
    enabled: Boolean(userId && supabase),
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('memberships')
        .select('organization_id, organizations(name, is_demo)')
        .eq('profile_id', userId!)
        .eq('active', true)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const orgId = membership.data?.organization_id ?? null;
  const permissions = useQuery({
    queryKey: ['permissions', orgId, userId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('my_permissions', { p_org: orgId! });
      if (error) throw error;
      return new Set(data ?? []);
    },
  });

  // MFA obrigatório para o papel: o banco já nega tudo sem aal2; aqui a interface leva à verificação
  const security = useQuery({
    queryKey: ['security-status', orgId, userId],
    enabled: Boolean(orgId),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('my_security_status', { p_org: orgId! });
      if (error) throw error;
      return data as {
        aal: string;
        mfa_obrigatorio: boolean;
        fatores_verificados: number;
        recuperacao_pendente: boolean;
      };
    },
  });

  const value = useMemo<OrgContextValue | null>(() => {
    if (!orgId || !userId || !permissions.data) return null;
    const perms = permissions.data;
    return {
      orgId,
      orgName: membership.data?.organizations?.name ?? '',
      isDemo: membership.data?.organizations?.is_demo ?? false,
      userId,
      permissions: perms,
      can: (p) => perms.has(p),
    };
  }, [orgId, userId, permissions.data, membership.data]);

  if (membership.isLoading || permissions.isLoading || security.isLoading) return <>{fallback}</>;
  if (security.data?.mfa_obrigatorio && security.data.aal !== 'aal2')
    return <MfaRequiredScreen recoveryPending={security.data.recuperacao_pendente} />;
  if (membership.isSuccess && !membership.data) {
    return (
      <div className="mx-auto max-w-prose px-4 py-16">
        <h1 className="text-2xl font-semibold">Seu acesso ainda não foi liberado</h1>
        <p className="mt-2 text-muted">
          Sua conta existe, mas não está vinculada a nenhuma organização. Peça a um administrador
          para concluir o convite.
        </p>
      </div>
    );
  }
  if (!value) return <>{fallback}</>;
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error('useOrg fora de OrgProvider');
  return ctx;
}

export function useOptionalOrg(): OrgContextValue | null {
  return useContext(OrgContext);
}

/** Cliente Supabase garantido (rotas internas só renderizam com Supabase configurado e sessão ativa). */
export function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}
