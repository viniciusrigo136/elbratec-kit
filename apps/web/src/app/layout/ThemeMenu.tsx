import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '@/lib/theme';

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Igual ao sistema', icon: Monitor },
];

export function ThemeMenu() {
  const { preference, setPreference } = useTheme();
  const Current = OPTIONS.find((o) => o.value === preference)?.icon ?? Monitor;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label="Tema da interface"
        className="inline-flex size-10 items-center justify-center rounded-control text-ink hover:bg-sunken"
      >
        <Current aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-48 rounded-panel border border-line bg-raised p-1 shadow-float"
        >
          <DropdownMenu.Label className="px-2 py-1.5 text-xs text-muted">Tema</DropdownMenu.Label>
          {OPTIONS.map((o) => (
            <DropdownMenu.Item
              key={o.value}
              onSelect={() => setPreference(o.value)}
              className="flex h-9 cursor-default items-center gap-2 rounded-control px-2 text-sm outline-none data-[highlighted]:bg-sunken"
            >
              <o.icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span className="flex-1">{o.label}</span>
              {preference === o.value ? (
                <Check aria-hidden="true" className="size-4 text-brand" />
              ) : null}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
