-- Require an existing clinic request before any plan change; keep existing RLS.
create or replace function private.require_requested_plan_v233()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.plan is distinct from old.plan and not (
    coalesce(old.requested_plan = new.plan and new.requested_plan is null,false)
    or coalesce(old.subscription_request_plan = new.plan and new.subscription_request_plan is null
      and new.subscription_confirmed_at is not null
      and new.subscription_confirmed_at is distinct from old.subscription_confirmed_at,false)
  ) then
    raise exception 'O plano só pode mudar após uma solicitação da clínica.';
  end if;
  return new;
end $$;
revoke all on function private.require_requested_plan_v233() from public, anon, authenticated;
drop trigger if exists require_requested_plan_v233 on public.clinics;
create trigger require_requested_plan_v233 before update on public.clinics
for each row execute function private.require_requested_plan_v233();
