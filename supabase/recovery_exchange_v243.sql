-- Reserve a recovery code while establishing the native Auth session.
-- Failed exchanges release the reservation; successful ones consume it once.
alter table private.recovery_codes_v237
 add column if not exists claim_id uuid,
 add column if not exists claim_until timestamptz;
create or replace function private.clear_recovery_claim_v243()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.token_hash is distinct from new.token_hash then
  new.claim_id:=null; new.claim_until:=null;
 end if;
 return new;
end $$;
revoke all on function private.clear_recovery_claim_v243() from public,anon,authenticated;
drop trigger if exists clear_recovery_claim_v243 on private.recovery_codes_v237;
create trigger clear_recovery_claim_v243 before update of token_hash on private.recovery_codes_v237
for each row execute function private.clear_recovery_claim_v243();

create or replace function private.reserve_recovery_code_v243(p_email text,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.recovery_codes_v237%rowtype; uid uuid; actual_email text; claim uuid;
begin
 if p_email is null or p_code is null or length(p_email)>254 or p_code !~ '^[A-F0-9]{24}$' then return jsonb_build_object('ok',false,'reason','INVALID_CODE'); end if;
 select u.id,u.email into uid,actual_email from auth.users u
 where lower(btrim(u.email))=lower(btrim(p_email)) and u.email_confirmed_at is not null
 and exists(select 1 from public.memberships m where m.user_id=u.id)
 and not exists(select 1 from public.platform_admins a where a.user_id=u.id)
 limit 1;
 if uid is null then return jsonb_build_object('ok',false,'reason','INVALID_CODE');end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,237));
 select * into c from private.recovery_codes_v237
 where user_id=uid and email=lower(btrim(p_email)) and token_hash=extensions.digest(p_code,'sha256') for update;
 if not found then return jsonb_build_object('ok',false,'reason','INVALID_CODE');end if;
 if c.used_at is not null then return jsonb_build_object('ok',false,'reason','USED_CODE');end if;
 if c.expires_at<=clock_timestamp() then return jsonb_build_object('ok',false,'reason','EXPIRED_CODE');end if;
 if c.claim_id is not null and c.claim_until>clock_timestamp() then return jsonb_build_object('ok',false,'reason','IN_PROGRESS');end if;
 claim:=gen_random_uuid();
 update private.recovery_codes_v237 set claim_id=claim,claim_until=least(c.expires_at,clock_timestamp()+interval '60 seconds') where user_id=uid;
 return jsonb_build_object('ok',true,'claimId',claim,'userId',uid,'email',actual_email);
end $$;
revoke all on function private.reserve_recovery_code_v243(text,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_recovery_code_v243(text,text) to service_role;
create or replace function public.reserve_recovery_code_v243(p_email text,p_code text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_recovery_code_v243(p_email,p_code) $$;
revoke all on function public.reserve_recovery_code_v243(text,text) from public,anon,authenticated,service_role;
grant execute on function public.reserve_recovery_code_v243(text,text) to service_role;

create or replace function private.finish_recovery_code_v243(p_user_id uuid,p_claim_id uuid,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare c private.recovery_codes_v237%rowtype; cid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,237));
 if p_success is distinct from true then
  update private.recovery_codes_v237 set claim_id=null,claim_until=null where user_id=p_user_id and claim_id=p_claim_id and used_at is null;
  return found;
 end if;
 update private.recovery_codes_v237 set used_at=clock_timestamp(),claim_id=null,claim_until=null
 where user_id=p_user_id and claim_id=p_claim_id and used_at is null and claim_until>clock_timestamp() and expires_at>clock_timestamp()
 returning * into c;
 if not found then return false;end if;
 update public.recovery_requests set code_used_at=c.used_at,status='Concluído' where id=c.request_id;
 select m.clinic_id into cid from public.memberships m where m.user_id=c.user_id order by m.clinic_id limit 1;
 insert into public.admin_log(clinic_id,action) values(cid,'Código temporário de recuperação utilizado');
 return true;
end $$;
revoke all on function private.finish_recovery_code_v243(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.finish_recovery_code_v243(uuid,uuid,boolean) to service_role;
create or replace function public.finish_recovery_code_v243(p_user_id uuid,p_claim_id uuid,p_success boolean)
returns boolean language sql security invoker set search_path='' as $$ select private.finish_recovery_code_v243(p_user_id,p_claim_id,p_success) $$;
revoke all on function public.finish_recovery_code_v243(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.finish_recovery_code_v243(uuid,uuid,boolean) to service_role;
