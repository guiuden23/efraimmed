-- EfraimMed 2.29: register real new Auth users immediately, before email confirmation.
-- Apply once to the existing v2.28 database BEFORE publishing the front ends.
-- Never automatically confirm an email or change the public Auth configuration here.
begin;
alter table public.clinics add column if not exists registration_name text;
alter table public.clinics add column if not exists registration_email text;
alter table public.clinics add column if not exists registration_consent boolean not null default false;

-- A private AFTER INSERT trigger is required: signup can return no session, and a
-- client-side RPC cannot safely identify an unconfirmed user. Metadata is treated
-- only as untrusted contact information, never as authorization or an approved plan.
create or replace function private.on_clinic_signup_v229()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  md jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  responsible text := trim(coalesce(md->>'name',''));
  clinic_name text := trim(coalesce(md->>'clinic_name',''));
  clinic_phone text := coalesce(md->>'clinic_phone','');
  clinic_plan text := coalesce(md->>'clinic_plan','');
  cid uuid;
begin
  -- Do not enrol platform administrators or unrelated Auth users.
  if md->>'clinic_signup_v229' is distinct from 'true' then return new; end if;
  if new.email is null or coalesce(new.is_anonymous,false) or
     length(responsible) not between 1 and 80 or length(clinic_name) not between 1 and 80 or
     length(new.email) > 254 or clinic_phone !~ '^[0-9]{10,15}$' or
     clinic_plan not in ('Essencial','Profissional','Clínica Pro','Enterprise') or
     md->>'clinic_consent' is distinct from 'true' then
    raise exception 'Dados de cadastro inválidos';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.id::text,0));
  if exists (select 1 from public.memberships where user_id=new.id) then return new; end if;
  insert into public.clinics(name,plan,phone,status,registration_name,registration_email,registration_consent)
    values(clinic_name,clinic_plan,clinic_phone,'Pendente',responsible,lower(new.email),true)
    returning id into cid;
  insert into public.memberships(user_id,clinic_id,role) values(new.id,cid,'Gestor');
  insert into public.units(clinic_id,name,address) values(cid,'Unidade principal','');
  insert into public.automations(clinic_id,key,name,trigger_when,enabled) values
    (cid,'confirm','Confirmação de consulta','Ao agendar',true),
    (cid,'remind','Lembrete de consulta','24 horas antes',true),
    (cid,'return','Convite de retorno','Na data de retorno',false);
  return new;
end $$;
revoke all on function private.on_clinic_signup_v229() from public, anon, authenticated;
drop trigger if exists efraimmed_clinic_signup_v229 on auth.users;
create trigger efraimmed_clinic_signup_v229 after insert on auth.users
for each row execute function private.on_clinic_signup_v229();

-- Preserve existing RLS and guard_clinic. Protect the additional registration
-- fields and ensure the initial trial is timestamped using server time.
create or replace function private.guard_registration_v229()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_admin() and
    (new.registration_name,new.registration_email,new.registration_consent) is distinct from
    (old.registration_name,old.registration_email,old.registration_consent) then
    raise exception 'Somente a administração pode alterar os dados originais de cadastro';
  end if;
  if new.status='Ativa' and old.status<>'Ativa' and old.approved_at is null then
    if auth.uid() is not null and not private.is_admin() then
      raise exception 'Somente a administração pode aprovar o acesso';
    end if;
    new.approved_at := statement_timestamp();
    new.trial_ends_at := new.approved_at + interval '7 days';
  end if;
  return new;
end $$;
revoke all on function private.guard_registration_v229() from public, anon, authenticated;
drop trigger if exists zz_guard_registration_v229 on public.clinics;
create trigger zz_guard_registration_v229 before update on public.clinics
for each row execute function private.guard_registration_v229();

-- Public readiness marker, intentionally returns no data or user identifiers.
create or replace function public.registration_flow_version()
returns integer language sql stable security invoker set search_path = '' as $$ select 229 $$;
revoke all on function public.registration_flow_version() from public;
grant execute on function public.registration_flow_version() to anon, authenticated;
commit;
