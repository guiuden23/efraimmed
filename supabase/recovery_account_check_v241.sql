-- A recovery request is accepted only for an existing clinic account.
-- Clients can submit their own request, but cannot read the account directory.
create or replace function private.validate_recovery_account_v241()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.email:=lower(btrim(new.email));
 if new.consent is distinct from true then raise exception 'RECOVERY_CONSENT_REQUIRED'; end if;
 if not exists (
  select 1 from auth.users u
  where lower(btrim(u.email))=new.email
  and exists(select 1 from public.memberships m where m.user_id=u.id)
  and not exists(select 1 from public.platform_admins a where a.user_id=u.id)
 ) then
  raise exception 'RECOVERY_ACCOUNT_NOT_FOUND';
 end if;
 return new;
end $$;
revoke all on function private.validate_recovery_account_v241() from public,anon,authenticated;
drop trigger if exists validate_recovery_account_v241 on public.recovery_requests;
create trigger validate_recovery_account_v241 before insert on public.recovery_requests
for each row execute function private.validate_recovery_account_v241();
