import { useQuery } from '@tanstack/react-query';
import { db, useOrg } from '@/lib/org';

/** Estado REAL das integrações (o worker reporta; nada aparece como ativo sem estar). */
export function useIntegrations() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['integrations', orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db()
        .from('integrations')
        .select('id, kind, status, details, last_check_at, last_error, updated_at')
        .eq('organization_id', orgId)
        .order('kind');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useIntegrationStatus(kind: string) {
  const all = useIntegrations();
  return { ...all, data: all.data?.find((i) => i.kind === kind) };
}
