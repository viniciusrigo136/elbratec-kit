import { useDeferredValue, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import * as Dialog from '@radix-ui/react-dialog';
import { useNavigate } from '@tanstack/react-router';
import { Building2, PlugZap, Search, ScrollText, UserRound } from 'lucide-react';
import { isProtocol, normalizeBrPhone } from '@elbratec/shared';
import { ALL_MODULES } from '@/app/modules';
import { useOptionalOrg } from '@/lib/org';
import { supabase } from '@/lib/supabase';

const ICON = {
  protocolo: ScrollText,
  cliente: Building2,
  equipamento: PlugZap,
  contato: UserRound,
} as const;
const groupClass =
  'pb-2 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1';
const itemClass =
  'flex h-11 cursor-default items-center gap-2.5 rounded-control px-2 text-sm text-ink data-[selected=true]:bg-sunken';

/**
 * Busca global (Ctrl/Cmd + K): módulos + registros do banco (protocolo, cliente, série, telefone)
 * via RPC search_global, que respeita RLS (cada pessoa encontra só o que pode ver).
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const navigate = useNavigate();
  const org = useOptionalOrg();
  const [query, setQuery] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const trimmed = query.trim();
  const looksLikeProtocol = isProtocol(trimmed);
  const phone = normalizeBrPhone(trimmed);
  const deferred = useDeferredValue(phone ?? trimmed);

  const records = useQuery({
    queryKey: ['search-global', org?.orgId, deferred],
    enabled: Boolean(org && supabase && deferred.length >= 3),
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('search_global', {
        p_org: org!.orgId,
        p_query: deferred,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  function close() {
    onOpenChange(false);
    setQuery('');
  }

  function openRecord(kind: string, id: string) {
    close();
    if (kind === 'protocolo') navigate({ to: '/protocolos/$ticketId', params: { ticketId: id } });
    else if (kind === 'cliente')
      navigate({ to: '/clientes/$customerId', params: { customerId: id } });
    else if (kind === 'equipamento')
      navigate({ to: '/equipamentos/$equipmentId', params: { equipmentId: id } });
    else navigate({ to: '/clientes' });
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-panel border border-line bg-raised shadow-float"
        >
          <Dialog.Title className="sr-only">Busca global</Dialog.Title>
          <Command label="Busca global" shouldFilter>
            <div className="flex items-center gap-2 border-b border-line px-4">
              <Search aria-hidden="true" className="size-4 text-muted" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Protocolo, série, telefone ou módulo"
                className="h-12 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
              />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-sm text-muted">
                {records.isFetching ? 'Buscando…' : `Nada encontrado para “${trimmed}”.`}
              </Command.Empty>

              {records.data && records.data.length > 0 ? (
                <Command.Group heading="Registros" className={groupClass}>
                  {records.data.map((r) => {
                    const Icon = ICON[r.kind as keyof typeof ICON] ?? ScrollText;
                    return (
                      <Command.Item
                        key={`${r.kind}-${r.id}`}
                        value={`registro ${trimmed} ${r.kind} ${r.title} ${r.subtitle ?? ''} ${r.id}`}
                        onSelect={() => openRecord(r.kind, r.id)}
                        className={itemClass}
                      >
                        <Icon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted"
                          strokeWidth={1.75}
                        />
                        <span className="tabular truncate">{r.title}</span>
                        <span className="truncate text-xs text-faint">{r.subtitle}</span>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              ) : null}

              {/* Sem sessão (vitrine de design): reconhece o formato e leva à lista filtrada */}
              {!org && (looksLikeProtocol || phone) ? (
                <Command.Group heading="Registros" className={groupClass}>
                  <Command.Item
                    value={`registro ${trimmed}`}
                    onSelect={() => {
                      close();
                      navigate({
                        to: '/protocolos',
                        search: { q: looksLikeProtocol ? trimmed.toUpperCase() : phone! } as never,
                      });
                    }}
                    className={itemClass}
                  >
                    <ScrollText aria-hidden="true" className="size-4 text-muted" />
                    {looksLikeProtocol
                      ? `Abrir protocolo ${trimmed.toUpperCase()}`
                      : `Protocolos do telefone ${phone}`}
                  </Command.Item>
                </Command.Group>
              ) : null}

              <Command.Group heading="Módulos" className={groupClass}>
                {ALL_MODULES.map((m) => (
                  <Command.Item
                    key={m.path}
                    value={`${m.label} ${m.description}`}
                    onSelect={() => {
                      close();
                      navigate({ to: m.path });
                    }}
                    className={itemClass}
                  >
                    <m.icon aria-hidden="true" className="size-4 text-muted" strokeWidth={1.75} />
                    <span>{m.label}</span>
                    <span className="truncate text-xs text-faint">{m.description}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
