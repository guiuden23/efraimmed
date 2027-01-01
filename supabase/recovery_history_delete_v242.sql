-- Central administrators may remove a historical entry before its 30-day expiry.
-- This endpoint cannot delete or modify active requests.
create or replace function private.delete_recovery_history_v242(p_protocol text,p_received_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acesso restrito'; end if;
 delete from public.recovery_history_v238
 where protocol=upper(p_protocol) and received_at=p_received_at;
 return found;
end $$;
revoke all on function private.delete_recovery_history_v242(text,timestamptz) from public,anon,authenticated;
grant execute on function private.delete_recovery_history_v242(text,timestamptz) to authenticated;
create or replace function public.delete_recovery_history_v242(p_protocol text,p_received_at timestamptz)
returns boolean language sql security invoker set search_path='' as $$ select private.delete_recovery_history_v242(p_protocol,p_received_at) $$;
revoke all on function public.delete_recovery_history_v242(text,timestamptz) from public,anon,authenticated;
grant execute on function public.delete_recovery_history_v242(text,timestamptz) to authenticated;
