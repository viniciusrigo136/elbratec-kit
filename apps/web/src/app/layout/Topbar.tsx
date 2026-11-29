import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Menu, Search, X } from 'lucide-react';
import { ThemeMenu } from './ThemeMenu';
import { CommandPalette } from './CommandPalette';
import { SidebarNav } from './Sidebar';
import { Wordmark } from './Wordmark';
import { UserMenu } from './UserMenu';

export function Topbar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  return (
    <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4 lg:px-6">
      {/* Menu em gaveta para telas estreitas */}
      <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
        <Dialog.Trigger
          aria-label="Abrir menu"
          className="inline-flex size-10 items-center justify-center rounded-control hover:bg-sunken lg:hidden"
        >
          <Menu aria-hidden="true" className="size-5" />
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 w-[min(300px,86vw)] overflow-y-auto bg-nav lg:hidden"
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-5">
              <Dialog.Title asChild>
                <span>
                  <Wordmark tone="onBrand" />
                </span>
              </Dialog.Title>
              <Dialog.Close
                aria-label="Fechar menu"
                className="inline-flex size-10 items-center justify-center rounded-control text-nav-text hover:bg-nav-active"
              >
                <X aria-hidden="true" className="size-5" />
              </Dialog.Close>
            </div>
            <SidebarNav onNavigate={() => setNavOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div className="lg:hidden">
        <Wordmark compact />
      </div>

      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="ml-auto flex h-10 items-center gap-2 rounded-control border border-line px-3 text-sm text-muted hover:border-line-strong lg:ml-0 lg:w-[min(440px,40vw)]"
      >
        <Search aria-hidden="true" className="size-4" />
        <span className="hidden sm:inline">Buscar protocolo, série ou telefone</span>
        <kbd className="ml-auto hidden rounded-[4px] border border-line px-1.5 text-xs text-faint lg:inline">
          Ctrl K
        </kbd>
      </button>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />

      <div className="flex items-center gap-1 lg:ml-auto">
        <ThemeMenu />
        <UserMenu />
      </div>
    </header>
  );
}
