-- Temporary module entitlement, separate from paid plan. Only central administrators
-- or trusted database maintenance can change it.
alter table public.clinics add column if not exists assistant_trial_until timestamptz;
create or replace function private.guard_assistant_trial_v235()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.assistant_trial_until is distinct from old.assistant_trial_until
 and auth.uid() is not null and not private.is_admin() then
  raise exception 'Apenas a administração pode liberar o teste do assistente.';
 end if;
 return new;
end $$;
revoke all on function private.guard_assistant_trial_v235() from public,anon,authenticated;
drop trigger if exists guard_assistant_trial_v235 on public.clinics;
create trigger guard_assistant_trial_v235 before update on public.clinics for each row execute function private.guard_assistant_trial_v235();
create or replace function private.assistant_access_v235(cid uuid)
returns boolean language sql stable security definer set search_path='' as $$
select private.role_in(cid) in ('Gestor','Recepção') and exists (
 select 1 from public.clinics where id=cid and archived_at is null and status='Ativa'
 and (subscription_confirmed_at is not null or trial_ends_at>now())
 and (plan in ('Profissional','Clínica Pro','Enterprise') or assistant_trial_until>now()))
$$;
revoke all on function private.assistant_access_v235(uuid) from public,anon,authenticated;
grant execute on function private.assistant_access_v235(uuid) to authenticated;
alter policy plan_v230 on public.handoffs using (private.assistant_access_v235(clinic_id)) with check (private.assistant_access_v235(clinic_id));
