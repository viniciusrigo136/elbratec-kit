import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/** Fatores TOTP do usuário e nível da sessão (aal1 = só senha; aal2 = senha + autenticador). */
export function useMfaState(enabled = true) {
  return useQuery({
    queryKey: ['mfa-state'],
    enabled: enabled && Boolean(supabase),
    queryFn: async () => {
      const [aal, factors] = await Promise.all([
        supabase!.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase!.auth.mfa.listFactors(),
      ]);
      if (aal.error) throw aal.error;
      if (factors.error) throw factors.error;
      return {
        current: aal.data.currentLevel,
        next: aal.data.nextLevel,
        verified: factors.data.totp.filter((f) => f.status === 'verified'),
        all: factors.data.all.filter((f) => f.factor_type === 'totp'),
      };
    },
  });
}

/** Depois de verificar ou cadastrar, tudo que depende de permissão é recarregado com o novo token. */
export function useAfterMfa() {
  const qc = useQueryClient();
  return async () => {
    await supabase?.auth.refreshSession();
    await qc.invalidateQueries();
  };
}

export async function verifyCode(factorId: string, code: string) {
  const { error } = await supabase!.auth.mfa.challengeAndVerify({
    factorId,
    code: code.replace(/\D/g, ''),
  });
  if (error)
    throw new Error(
      /bloquead|locked/i.test(error.message) ? 'ELB_MFA_LOCKED' : 'ELB_MFA_INVALID_CODE',
    );
}

export async function logSecurity(
  type: 'mfa_inscrito' | 'mfa_fator_removido' | 'acesso_negado_mfa' | 'logout',
  info?: string,
) {
  await supabase?.rpc('security_event_log', { p_type: type, p_detail: info ? { info } : {} });
}
