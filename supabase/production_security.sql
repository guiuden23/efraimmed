-- RLS hardening and server-side audit, preserving existing client routes.
alter function public.create_clinic(text,text,text) set schema private;
revoke all on function private.create_clinic(text,text,text) from public, anon;
grant execute on function private.create_clinic(text,text,text) to authenticated;
create function public.create_clinic(clinic_name text, clinic_plan text, clinic_phone text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.create_clinic(clinic_name,clinic_plan,clinic_phone) $$;
revoke all on function public.create_clinic(text,text,text) from public, anon;
grant execute on function public.create_clinic(text,text,text) to authenticated;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.platform_admins a join auth.users u on u.id=a.user_id
where a.user_id=auth.uid() and u.email_confirmed_at is not null
and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)) $$;
create or replace function private.role_in(c uuid) returns text
language sql stable security definer set search_path = ''
as $$ select m.role from public.memberships m join public.clinics k on k.id=m.clinic_id
join auth.users u on u.id=m.user_id
where m.user_id=auth.uid() and m.clinic_id=c and k.status='Ativa'
and (k.subscription_confirmed_at is not null or k.trial_ends_at>now())
and u.email_confirmed_at is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) $$;
-- Explicit denial of public client access to credential and provider dispatch tables.
revoke all on schema whatsapp_private from public, anon, authenticated;
revoke all on all tables in schema whatsapp_private from public, anon, authenticated;
-- Append-only server-generated audit; never copy patient details, message content or credentials.
create table public.security_audit (
  id bigint generated always as identity primary key,
  clinic_id uuid,
  actor_id uuid,
  event_table text not null,
  event_action text not null check (event_action in ('INSERT','UPDATE','DELETE')),
  created_at timestamptz not null default now()
);
alter table public.security_audit enable row level security;
revoke all on public.security_audit from public, anon, authenticated;
grant select on public.security_audit to authenticated;
create policy audit_read on public.security_audit for select to authenticated
using (private.is_admin() or private.role_in(clinic_id)='Gestor');
create index security_audit_clinic_time_idx on public.security_audit(clinic_id,created_at desc);
create function private.audit_mutations() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare j jsonb; cid uuid;
begin
  j := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  if tg_table_name='clinics' then cid := (j->>'id')::uuid;
  else cid := nullif(j->>'clinic_id','')::uuid; end if;
  insert into public.security_audit(clinic_id,actor_id,event_table,event_action)
  values(cid,auth.uid(),tg_table_name,tg_op);
  return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function private.audit_mutations() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['clinics','memberships','platform_admins','patients','appointments','messages','finance_entries','staff','units','automations','blocks','tickets','handoffs'] loop
    execute format('create trigger security_audit_mutation after insert or update or delete on public.%I for each row execute function private.audit_mutations()',t);
  end loop;
end $$;
-- Auditing only metadata for provider operations; never log vault tokens or message contents.
create trigger security_audit_mutation after insert or update or delete on whatsapp_private.connections for each row execute function private.audit_mutations();
create trigger security_audit_mutation after insert or update or delete on whatsapp_private.dispatches for each row execute function private.audit_mutations();
