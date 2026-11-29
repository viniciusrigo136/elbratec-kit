import { useQuery } from '@tanstack/react-query';
import { db, useOrg } from '@/lib/org';

export const FAMILY_LABEL = {
  ac: 'AC',
  dc: 'DC integrado',
  split: 'Split',
  inversor: 'Inversor',
  bess: 'BESS',
  outro: 'Outro',
} as const;
export type Family = keyof typeof FAMILY_LABEL;

export function useModels() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['models', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('product_models')
        .select(
          'id, code, commercial_name, family, power_kw, status, connector_types, manufacturers(name), departments(name), equipment(count)',
        )
        .eq('organization_id', orgId)
        .order('family')
        .order('commercial_name');
      if (error) throw error;
      return data ?? [];
    },
  });
}
