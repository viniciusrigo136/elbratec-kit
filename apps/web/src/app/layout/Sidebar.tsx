import { Link } from '@tanstack/react-router';
import { MODULE_GROUPS } from '@/app/modules';
import { Wordmark } from './Wordmark';

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Módulos" className="flex flex-col gap-5 px-3 pb-6">
      {MODULE_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-2 pb-1 text-xs text-nav-muted">{group.label}</p>
          <ul className="flex flex-col">
            {group.modules.map((m) => (
              <li key={m.path}>
                <Link
                  to={m.path}
                  onClick={onNavigate}
                  activeOptions={{ exact: m.path === '/configuracoes' }}
                  className="group flex h-9 items-center gap-2.5 rounded-control px-2 text-sm text-nav-text/90 hover:bg-nav-active hover:text-nav-text focus-visible:outline-white data-[status=active]:bg-nav-active data-[status=active]:font-semibold data-[status=active]:text-nav-text"
                >
                  <m.icon
                    aria-hidden="true"
                    className="size-4 shrink-0 opacity-80"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{m.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto bg-nav lg:flex">
      <div className="px-5 pt-5 pb-6">
        <Wordmark tone="onBrand" />
      </div>
      <SidebarNav />
    </aside>
  );
}
