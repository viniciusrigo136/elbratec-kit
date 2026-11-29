import { useDeferredValue, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { FieldShell } from '@/components/ui/Field';
import { db, useOrg } from '@/lib/org';

export interface PickedCustomer {
  id: string;
  legal_name: string;
}

/** Busca de cliente por nome (servidor, sob RLS). */
export function CustomerPicker({
  value,
  onChange,
  label = 'Cliente',
}: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  label?: string;
}) {
  const { orgId } = useOrg();
  const [term, setTerm] = useState('');
  const deferred = useDeferredValue(term.trim());
  const results = useQuery({
    queryKey: ['customer-search', orgId, deferred],
    enabled: deferred.length >= 2 && !value,
    queryFn: async () => {
      const safe = deferred.replace(/[,()%]/g, ' ');
      const { data, error } = await db()
        .from('customers')
        .select('id, legal_name, trade_name, city, state')
        .eq('organization_id', orgId)
        .is('archived_at', null)
        .or(`legal_name.ilike.%${safe}%,trade_name.ilike.%${safe}%`)
        .order('legal_name')
        .limit(8);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (value) {
    return (
      <FieldShell label={label}>
        {({ id }) => (
          <div
            id={id}
            className="flex h-11 items-center justify-between rounded-control border border-line-strong bg-sunken px-3 text-[15px]"
          >
            <span className="truncate">{value.legal_name}</span>
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label="Trocar cliente"
              className="inline-flex size-8 items-center justify-center rounded-control hover:bg-surface"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        )}
      </FieldShell>
    );
  }

  return (
    <FieldShell
      label={label}
      hint="Digite ao menos 2 letras do nome. Pode ficar em branco se o cliente ainda não foi identificado."
    >
      {({ id, describedBy }) => (
        <div className="relative">
          <input
            id={id}
            aria-describedby={describedBy}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            autoComplete="off"
            className="h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-[15px]"
          />
          {results.data && results.data.length > 0 ? (
            <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-control border border-line bg-raised shadow-float">
              {results.data.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange({ id: c.id, legal_name: c.legal_name });
                      setTerm('');
                    }}
                    className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-sunken"
                  >
                    <span className="font-medium">{c.legal_name}</span>
                    <span className="text-xs text-muted">
                      {[c.trade_name, c.city && `${c.city}/${c.state ?? ''}`]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {results.data && results.data.length === 0 && deferred.length >= 2 ? (
            <p className="mt-1 text-xs text-muted">Nenhum cliente com esse nome.</p>
          ) : null}
        </div>
      )}
    </FieldShell>
  );
}
