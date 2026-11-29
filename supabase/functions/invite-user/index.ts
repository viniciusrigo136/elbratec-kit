// Convite de membro da equipe (PERMISSOES_E_SEGURANCA.md §4).
// 1) valida o JWT de quem chama e a permissão user.manage NA organização pedida (via RPC sob RLS);
// 2) só então usa a chave de serviço (existente apenas no servidor) para convidar e vincular.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { corsHeaders, json } from '../_shared/cors.ts';

const Body = z.object({
  organization_id: z.string().uuid(),
  email: z.string().email().max(254),
  full_name: z.string().trim().min(2).max(120),
  role_codes: z
    .array(z.string().regex(/^[a-z_]{2,40}$/))
    .min(1)
    .max(6),
  department_ids: z.array(z.string().uuid()).max(30).default([]),
  redirect_to: z.string().url().optional(),
});

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'ELB_METHOD_NOT_ALLOWED' }, 405, origin);

  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: 'ELB_FORBIDDEN' }, 401, origin);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'ELB_INVALID_INPUT' }, 400, origin);
  const input = parsed.data;
  if (input.role_codes.includes('cliente')) return json({ error: 'ELB_INVALID_ROLE' }, 400, origin);

  const url = Deno.env.get('SUPABASE_URL')!;
  // Cliente com o JWT de quem chama: a checagem de permissão passa pelo banco
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: me } = await caller.auth.getUser();
  if (!me.user) return json({ error: 'ELB_FORBIDDEN' }, 401, origin);
  const { data: perms, error: permErr } = await caller.rpc('my_permissions', {
    p_org: input.organization_id,
  });
  if (permErr || !(perms as string[] | null)?.includes('user.manage'))
    return json({ error: 'ELB_FORBIDDEN' }, 403, origin);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: roles, error: rolesErr } = await admin
    .from('roles')
    .select('id, code')
    .in('code', input.role_codes);
  if (rolesErr || roles.length !== input.role_codes.length)
    return json({ error: 'ELB_INVALID_ROLE' }, 400, origin);
  if (input.department_ids.length) {
    const { count } = await admin
      .from('departments')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.organization_id)
      .in('id', input.department_ids);
    if (count !== input.department_ids.length)
      return json({ error: 'ELB_INVALID_DEPARTMENT' }, 400, origin);
  }

  // Convida; se a pessoa já tem conta, reaproveita o perfil existente
  let profileId: string | null = null;
  const invite = await admin.auth.admin.inviteUserByEmail(input.email, {
    data: { full_name: input.full_name, kind: 'staff' },
    redirectTo: input.redirect_to,
  });
  if (invite.data.user) {
    profileId = invite.data.user.id;
  } else {
    const { data: existing } = await admin
      .from('profiles')
      .select('id')
      .eq('email', input.email.toLowerCase())
      .maybeSingle();
    if (!existing) return json({ error: 'ELB_INVITE_FAILED' }, 502, origin);
    profileId = existing.id;
  }

  const { data: membership, error: memErr } = await admin
    .from('memberships')
    .upsert(
      {
        profile_id: profileId,
        organization_id: input.organization_id,
        active: true,
        invited_by: me.user.id,
      },
      { onConflict: 'profile_id,organization_id' },
    )
    .select('id')
    .single();
  if (memErr) return json({ error: 'ELB_INVITE_FAILED' }, 500, origin);

  await admin.from('membership_roles').delete().eq('membership_id', membership.id);
  await admin
    .from('membership_roles')
    .insert(roles.map((r) => ({ membership_id: membership.id, role_id: r.id })));
  await admin.from('membership_departments').delete().eq('membership_id', membership.id);
  if (input.department_ids.length) {
    await admin
      .from('membership_departments')
      .insert(
        input.department_ids.map((d) => ({ membership_id: membership.id, department_id: d })),
      );
  }

  return json({ membership_id: membership.id, invited: Boolean(invite.data.user) }, 200, origin);
});
