-- Manual removal uses the same 30-day metadata history as automatic retention.
alter table public.recovery_history_v238
 add column if not exists deletion_method text not null default 'Automática'
 check(deletion_method in ('Automática','Manual'));

create or replace function private.delete_recovery_request_v239(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare r record;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acesso restrito'; end if;
 delete from public.recovery_requests where id=p_id returning id,created_at,status into r;
 if not found then return false; end if;
 -- The FK cascade revokes any remaining unredeemed recovery code.
 if r.created_at>now()-interval '30 days' then
  insert into public.recovery_history_v238(protocol,received_at,final_status,purged_at,deletion_method)
  values(upper(left(r.id::text,8)),r.created_at,r.status,now(),'Manual')
  on conflict(protocol,received_at) do nothing;
 end if;
 return true;
end $$;
revoke all on function private.delete_recovery_request_v239(uuid) from public,anon,authenticated;
grant execute on function private.delete_recovery_request_v239(uuid) to authenticated;
create or replace function public.delete_recovery_request_v239(p_id uuid)
returns boolean language sql security invoker set search_path='' as $$ select private.delete_recovery_request_v239(p_id) $$;
revoke all on function public.delete_recovery_request_v239(uuid) from public,anon,authenticated;
grant execute on function public.delete_recovery_request_v239(uuid) to authenticated;
