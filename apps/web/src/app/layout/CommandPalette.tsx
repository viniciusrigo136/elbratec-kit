import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import * as Dialog from '@radix-ui/react-dialog';
import { useNavigate } from '@tanstack/react-router';
import { Search, ScrollText } from 'lucide-react';
import { isProtocol, normalizeBrPhone } from '@elbratec/shared';
import { ALL_MODULES } from '@/app/modules';

/**
 * Busca global (Ctrl/Cmd + K). Hoje navega entre módulos e reconhece protocolos e telefones.
 * A partir da Fase 1, a consulta por protocolo, série, cliente e telefone vai ao banco (RPC de busca com RLS).
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const navigate = useNavigate();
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

  function go(path: string, search?: Record<string, string>) {
    onOpenChange(false);
    setQuery('');
    navigate({ to: path, search: search as never });
  }

  const trimmed = query.trim();
  const looksLikeProtocol = isProtocol(trimmed);
  const phone = normalizeBrPhone(trimmed);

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
                Nada encontrado para “{trimmed}”.
              </Command.Empty>
              {looksLikeProtocol || phone ? (
                <Command.Group
                  heading="Registros"
                  className="pb-2 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1"
                >
                  <Command.Item
                    value={`registro ${trimmed}`}
                    onSelect={() =>
                      go('/protocolos', { q: looksLikeProtocol ? trimmed.toUpperCase() : phone! })
                    }
                    className="flex h-10 cursor-default items-center gap-2 rounded-control px-2 text-sm text-ink data-[selected=true]:bg-sunken"
                  >
                    <ScrollText aria-hidden="true" className="size-4 text-muted" />
                    {looksLikeProtocol
                      ? `Abrir protocolo ${trimmed.toUpperCase()}`
                      : `Protocolos do telefone ${phone}`}
                  </Command.Item>
                </Command.Group>
              ) : null}
              <Command.Group
                heading="Módulos"
                className="text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1"
              >
                {ALL_MODULES.map((m) => (
                  <Command.Item
                    key={m.path}
                    value={`${m.label} ${m.description}`}
                    onSelect={() => go(m.path)}
                    className="flex h-10 cursor-default items-center gap-2.5 rounded-control px-2 text-sm text-ink data-[selected=true]:bg-sunken"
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
