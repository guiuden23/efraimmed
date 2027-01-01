-- Administrative recovery codes: random, hashed, one per verified account,
-- five-minute lifetime, one-time redemption. No password is generated or stored.
alter table public.recovery_requests
 add column if not exists code_expires_at timestamptz,
 add column if not exists code_used_at timestamptz;
create table if not exists private.recovery_codes_v237(
 user_id uuid primary key,
 request_id uuid not null references public.recovery_requests(id) on delete cascade,
 email text not null,
 token_hash bytea not null,
 issued_by uuid not null,
 expires_at timestamptz not null,
 used_at timestamptz
);
alter table private.recovery_codes_v237 enable row level security;
revoke all on private.recovery_codes_v237 from public,anon,authenticated,service_role;

create or replace function private.issue_recovery_code_v237(p_request uuid,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.recovery_requests%rowtype; account_id uuid; account_email text; code text; expiry timestamptz; previous_request uuid; cid uuid;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acesso restrito'; end if;
 if p_verified is distinct from true then raise exception 'Confirme a identidade do titular e o e-mail cadastrado.'; end if;
 select * into r from public.recovery_requests where id=p_request and consent is true;
 if not found then raise exception 'Solicitação inválida'; end if;
 select u.id,u.email into account_id,account_email
 from auth.users u
 where lower(btrim(u.email))=lower(btrim(r.email)) and u.email_confirmed_at is not null
 and exists(select 1 from public.memberships m where m.user_id=u.id)
 and not exists(select 1 from public.platform_admins a where a.user_id=u.id)
 limit 1;
 if account_id is null then raise exception 'O e-mail informado não corresponde a uma conta de clínica confirmada. Verifique o cadastro antes de continuar.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(account_id::text,237));
 select request_id into previous_request from private.recovery_codes_v237 where user_id=account_id;
 code:=upper(encode(extensions.gen_random_bytes(12),'hex'));
 expiry:=clock_timestamp()+interval '5 minutes';
 insert into private.recovery_codes_v237(user_id,request_id,email,token_hash,issued_by,expires_at,used_at)
 values(account_id,r.id,lower(account_email),extensions.digest(code,'sha256'),auth.uid(),expiry,null)
 on conflict(user_id) do update set request_id=excluded.request_id,email=excluded.email,token_hash=excluded.token_hash,
 issued_by=excluded.issued_by,expires_at=excluded.expires_at,used_at=null;
 if previous_request is not null and previous_request is distinct from r.id then
  update public.recovery_requests set code_expires_at=clock_timestamp() where id=previous_request and code_used_at is null;
 end if;
 update public.recovery_requests set status='Em atendimento',code_expires_at=expiry,code_used_at=null where id=r.id;
 select m.clinic_id into cid from public.memberships m where m.user_id=account_id order by m.clinic_id limit 1;
 insert into public.admin_log(clinic_id,action) values(cid,'Código temporário de recuperação emitido (5 minutos)');
 return jsonb_build_object('code',code,'email',account_email,'expiresAt',expiry);
end $$;
revoke all on function private.issue_recovery_code_v237(uuid,boolean) from public,anon,authenticated;
grant execute on function private.issue_recovery_code_v237(uuid,boolean) to authenticated;
create or replace function public.issue_recovery_code_v237(p_request uuid,p_verified boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.issue_recovery_code_v237(p_request,p_verified) $$;
revoke all on function public.issue_recovery_code_v237(uuid,boolean) from public,anon,authenticated;
grant execute on function public.issue_recovery_code_v237(uuid,boolean) to authenticated;

create or replace function private.consume_recovery_code_v237(p_email text,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare found_code private.recovery_codes_v237%rowtype; actual_email text; cid uuid;
begin
 if p_email is null or p_code is null or length(p_email)>254 or p_code !~ '^[A-F0-9]{24}$' then return null; end if;
 update private.recovery_codes_v237 c set used_at=clock_timestamp()
 from auth.users u
 where c.user_id=u.id and lower(btrim(u.email))=lower(btrim(p_email))
 and c.email=lower(btrim(p_email)) and u.email_confirmed_at is not null
 and c.token_hash=extensions.digest(p_code,'sha256')
 and c.used_at is null and c.expires_at>clock_timestamp()
 and not exists(select 1 from public.platform_admins a where a.user_id=u.id)
 and exists(select 1 from public.memberships m where m.user_id=u.id)
 returning c.* into found_code;
 if not found then return null; end if;
 select email into actual_email from auth.users where id=found_code.user_id;
 update public.recovery_requests set code_used_at=found_code.used_at where id=found_code.request_id;
 select m.clinic_id into cid from public.memberships m where m.user_id=found_code.user_id order by m.clinic_id limit 1;
 insert into public.admin_log(clinic_id,action) values(cid,'Código temporário de recuperação utilizado');
 return jsonb_build_object('email',actual_email,'userId',found_code.user_id);
end $$;
revoke all on function private.consume_recovery_code_v237(text,text) from public,anon,authenticated,service_role;
grant execute on function private.consume_recovery_code_v237(text,text) to service_role;
create or replace function public.consume_recovery_code_v237(p_email text,p_code text)
returns jsonb language sql security invoker set search_path='' as $$ select private.consume_recovery_code_v237(p_email,p_code) $$;
revoke all on function public.consume_recovery_code_v237(text,text) from public,anon,authenticated,service_role;
grant execute on function public.consume_recovery_code_v237(text,text) to service_role;

-- Service-role RPC must resolve the private implementation.
grant usage on schema private to service_role;
