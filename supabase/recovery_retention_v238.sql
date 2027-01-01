-- Complete recovery requests are retained for 12 days. The remaining
-- 30-day history stores operational metadata only, never contact data or codes.
create extension if not exists pg_cron;
create table if not exists public.recovery_history_v238(
 protocol text not null check(protocol ~ '^[A-F0-9]{8}$'),
 received_at timestamptz not null,
 final_status text not null,
 purged_at timestamptz not null,
 primary key(protocol,received_at)
);
alter table public.recovery_history_v238 enable row level security;
revoke all on public.recovery_history_v238 from public,anon,authenticated;
grant select on public.recovery_history_v238 to authenticated;
drop policy if exists admin_read on public.recovery_history_v238;
create policy admin_read on public.recovery_history_v238 for select to authenticated using(private.is_admin());
create index if not exists recovery_requests_created_v238 on public.recovery_requests(created_at);
create index if not exists recovery_history_received_v238 on public.recovery_history_v238(received_at);

create or replace function private.purge_recovery_requests_v238()
returns void language plpgsql security definer set search_path='' as $$
begin
 -- Archive only non-contact metadata. The code row is removed by its FK cascade.
 with purged as (
  delete from public.recovery_requests
  where created_at <= now()-interval '12 days'
  returning id,created_at,status
 )
 insert into public.recovery_history_v238(protocol,received_at,final_status,purged_at)
 select upper(left(id::text,8)),created_at,status,now()
 from purged where created_at>now()-interval '30 days'
 on conflict(protocol,received_at) do nothing;
 delete from public.recovery_history_v238 where received_at <= now()-interval '30 days';
end $$;
revoke all on function private.purge_recovery_requests_v238() from public,anon,authenticated,service_role;

select cron.schedule('efraimmed-recovery-retention-v238','*/15 * * * *',
 'select private.purge_recovery_requests_v238();');
