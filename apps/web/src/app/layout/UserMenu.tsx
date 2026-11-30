import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';

function initials(email: string) {
  return email.slice(0, 2).toUpperCase();
}

export function UserMenu() {
  const session = useSession();
  const navigate = useNavigate();
  if (session.status !== 'signed_in') return null;
  const email = session.session.user.email ?? '';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Conta de ${email}`}
        className="inline-flex size-9 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand"
      >
        {initials(email)}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-56 rounded-panel border border-line bg-raised p-1 shadow-float"
        >
          <DropdownMenu.Label className="truncate px-2 py-1.5 text-sm text-muted">
            {email}
          </DropdownMenu.Label>
          <DropdownMenu.Item
            onSelect={() => navigate({ to: '/conta/seguranca' })}
            className="flex h-9 cursor-default items-center gap-2 rounded-control px-2 text-sm outline-none data-[highlighted]:bg-sunken"
          >
            <ShieldCheck aria-hidden="true" className="size-4" /> Segurança da conta
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={async () => {
              await supabase?.rpc('security_event_log', { p_type: 'logout', p_detail: {} });
              await supabase?.auth.signOut();
              navigate({ to: '/entrar' });
            }}
            className="flex h-9 cursor-default items-center gap-2 rounded-control px-2 text-sm outline-none data-[highlighted]:bg-sunken"
          >
            <LogOut aria-hidden="true" className="size-4" /> Sair
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
