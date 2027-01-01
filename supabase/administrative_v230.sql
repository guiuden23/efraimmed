-- EfraimMed 2.30: limited public lead intake, central plan changes and archive.
begin;
grant insert (id,first_name,last_name,email,phone,audience,plan,intent,consent) on public.leads to anon, authenticated;
alter table public.clinics add column if not exists archived_at timestamptz;
-- Keep audit private to platform administrators.
alter policy audit_read on public.security_audit using (private.is_admin());
-- The authenticated owner may request a plan, but cannot self-approve or archive.
create or replace function private.guard_clinic()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not private.is_admin() then
    if (new.id,new.plan,new.status,new.trial_ends_at,new.approved_at,new.subscription_confirmed_at,new.created_at,new.archived_at)
       is distinct from (old.id,old.plan,old.status,old.trial_ends_at,old.approved_at,old.subscription_confirmed_at,old.created_at,old.archived_at)
       then raise exception 'Apenas a administração pode alterar plano, status ou arquivar'; end if;
    if old.archived_at is not null then raise exception 'Cadastro excluído'; end if;
    if new.requested_plan is distinct from old.requested_plan and
       (private.role_in(old.id) is distinct from 'Gestor' or new.requested_plan=old.plan)
       then raise exception 'Solicitação de plano inválida'; end if;
  end if;
  if new.archived_at is not null then
    new.status:='Suspensa'; new.requested_plan:=null; new.subscription_request_plan:=null;
  end if;
  return new;
end $$;
revoke all on function private.guard_clinic() from public, anon, authenticated;
-- Auth login metadata stays inaccessible to ordinary clinic users.
create or replace function private.admin_clinic_access_v230()
returns table(clinic_id uuid,email text,last_seen timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Acesso restrito'; end if;
  return query select k.id, coalesce(nullif(k.registration_email,''), (select u.email::text from public.memberships m join auth.users u on u.id=m.user_id where m.clinic_id=k.id and m.role='Gestor' order by u.created_at limit 1)),
    (select max(u.last_sign_in_at) from public.memberships m join auth.users u on u.id=m.user_id where m.clinic_id=k.id)
    from public.clinics k where k.archived_at is null;
end $$;
revoke all on function private.admin_clinic_access_v230() from public,anon,authenticated;
grant execute on function private.admin_clinic_access_v230() to authenticated;
create or replace function public.admin_clinic_access_v230()
returns table(clinic_id uuid,email text,last_seen timestamptz)
language sql stable security invoker set search_path='' as $$select * from private.admin_clinic_access_v230()$$;
revoke all on function public.admin_clinic_access_v230() from public,anon,authenticated;
grant execute on function public.admin_clinic_access_v230() to authenticated;
-- Client subscriptions see only rows allowed by the existing clinic SELECT RLS.
do $$ begin
if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='clinics') then
  alter publication supabase_realtime add table public.clinics;
end if;
end $$;
-- Enforce paid administrative modules server-side, not just in navigation.
create or replace function private.professional_access_v230(cid uuid)
returns boolean language sql stable security definer set search_path='' as $$
select private.role_in(cid) is not null and exists(select 1 from public.clinics where id=cid and plan in ('Profissional','Clínica Pro','Enterprise') and archived_at is null)
$$;
revoke all on function private.professional_access_v230(uuid) from public,anon,authenticated;
grant execute on function private.professional_access_v230(uuid) to authenticated;
do $$ declare t text; begin foreach t in array array['messages','automations','handoffs','finance_entries'] loop
execute format('drop policy if exists plan_v230 on public.%I',t);
execute format('create policy plan_v230 on public.%I as restrictive for all to authenticated using (private.professional_access_v230(clinic_id)) with check (private.professional_access_v230(clinic_id))',t);
end loop; end $$;
commit;
