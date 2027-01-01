-- API keys are stored in Supabase Vault. Only server-side service_role may access this schema.
create schema if not exists whatsapp_private;
revoke all on schema whatsapp_private from public, anon, authenticated;
grant usage on schema whatsapp_private to service_role;
create table whatsapp_private.connections (
 clinic_id uuid primary key references public.clinics(id) on delete cascade,
 phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{5,30}$'),
 waba_id text not null check (waba_id ~ '^[0-9]{5,30}$'),
 display_phone text not null,
 language text not null default 'pt_BR',
 templates jsonb not null,
 vault_id uuid not null unique,
 updated_at timestamptz not null default now()
);
create table whatsapp_private.dispatches (
 message_id uuid primary key,
 clinic_id uuid not null references public.clinics(id) on delete cascade,
 status text not null check (status in ('Enviando','Aceita pela Meta','Falhou','Resultado incerto')),
 meta_id text,
 created_at timestamptz not null default now(),
 finished_at timestamptz
);
create index on whatsapp_private.dispatches (clinic_id, created_at desc);
alter table whatsapp_private.connections enable row level security;
alter table whatsapp_private.dispatches enable row level security;
revoke all on all tables in schema whatsapp_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema whatsapp_private to service_role;
alter table public.patients add column if not exists whatsapp_phone text check (whatsapp_phone is null or whatsapp_phone ~ '^[1-9][0-9]{9,14}$');
alter table public.patients add column if not exists whatsapp_opt_in boolean not null default false;
alter table public.patients add column if not exists whatsapp_opt_in_at timestamptz;
alter table public.messages add column if not exists whatsapp_status text check (whatsapp_status is null or whatsapp_status in ('Enviando','Aceita pela Meta','Falhou','Resultado incerto'));
create or replace function whatsapp_private.patient_wa_consent() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.whatsapp_opt_in then new.whatsapp_opt_in_at:=null;
 elsif new.whatsapp_phone is null then raise exception 'Informe telefone internacional com DDI';
 elsif tg_op='INSERT' then new.whatsapp_opt_in_at:=now();
 elsif old.whatsapp_phone is distinct from new.whatsapp_phone then new.whatsapp_opt_in:=false; new.whatsapp_opt_in_at:=null;
 elsif not old.whatsapp_opt_in then new.whatsapp_opt_in_at:=now();
 else new.whatsapp_opt_in_at:=old.whatsapp_opt_in_at;
 end if;
 return new;
end $$;
create trigger patient_wa_consent before insert or update on public.patients for each row execute function whatsapp_private.patient_wa_consent();
create or replace function whatsapp_private.guard_message_wa() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user not in ('postgres','service_role','supabase_admin') then
  if tg_op='DELETE' then
   if old.whatsapp_status is not null then raise exception 'Histórico de envio não pode ser excluído'; end if; return old;
  elsif tg_op='INSERT' then
   if new.whatsapp_status is not null then raise exception 'Status de envio reservado ao servidor'; end if;
  elsif old.whatsapp_status is not null or new.whatsapp_status is distinct from old.whatsapp_status then
   raise exception 'Histórico de envio protegido';
  end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger guard_message_wa before insert or update or delete on public.messages for each row execute function whatsapp_private.guard_message_wa();
-- These invoker RPCs are deliberately executable only by the trusted Edge Function's service_role.
create or replace function whatsapp_private.authorize(p_actor uuid,p_clinic uuid,p_manage boolean) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.memberships m join public.clinics c on c.id=m.clinic_id
 where m.user_id=p_actor and c.id=p_clinic and c.status='Ativa'
 and (c.subscription_confirmed_at is not null or c.trial_ends_at>now())
 and c.plan in ('Profissional','Clínica Pro','Enterprise')
 and (m.role='Gestor' or (not p_manage and m.role='Recepção')))
$$;
revoke execute on function whatsapp_private.authorize(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function whatsapp_private.authorize(uuid,uuid,boolean) to service_role;
create or replace function public.wa_config_get(p_actor uuid,p_clinic uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c whatsapp_private.connections%rowtype;
begin
 if not whatsapp_private.authorize(p_actor,p_clinic,false) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 select * into c from whatsapp_private.connections where clinic_id=p_clinic;
 if not found then return jsonb_build_object('connected',false); end if;
 return jsonb_build_object('connected',true,'phoneNumberId',c.phone_number_id,'wabaId',c.waba_id,'displayPhone',c.display_phone,'language',c.language,'templates',c.templates);
end $$;
create or replace function public.wa_config_save(p_actor uuid,p_clinic uuid,p_phone_id text,p_waba_id text,p_display_phone text,p_token text,p_language text,p_templates jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare old_secret uuid; new_secret uuid;
begin
 if not whatsapp_private.authorize(p_actor,p_clinic,true) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 if length(p_token)<20 or length(p_token)>4096 or p_language !~ '^[a-z]{2}(_[A-Z]{2})?$' or jsonb_typeof(p_templates)<>'object' then raise exception 'Configuração inválida'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_clinic::text,1));
 select vault_id into old_secret from whatsapp_private.connections where clinic_id=p_clinic;
 new_secret:=vault.create_secret(p_token);
 insert into whatsapp_private.connections(clinic_id,phone_number_id,waba_id,display_phone,language,templates,vault_id)
 values(p_clinic,p_phone_id,p_waba_id,p_display_phone,p_language,p_templates,new_secret)
 on conflict(clinic_id) do update set phone_number_id=excluded.phone_number_id,waba_id=excluded.waba_id,display_phone=excluded.display_phone,language=excluded.language,templates=excluded.templates,vault_id=excluded.vault_id,updated_at=now();
 if old_secret is not null then delete from vault.secrets where id=old_secret; end if;
 return public.wa_config_get(p_actor,p_clinic);
end $$;
create or replace function public.wa_config_disconnect(p_actor uuid,p_clinic uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare old_secret uuid;
begin
 if not whatsapp_private.authorize(p_actor,p_clinic,true) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_clinic::text,1));
 delete from whatsapp_private.connections where clinic_id=p_clinic returning vault_id into old_secret;
 if old_secret is not null then delete from vault.secrets where id=old_secret; end if;
 return true;
end $$;
create or replace function public.wa_dispatch_reserve(p_actor uuid,p_clinic uuid,p_message uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c whatsapp_private.connections%rowtype; m public.messages%rowtype; p public.patients%rowtype; template_name text; secret text;
begin
 if not whatsapp_private.authorize(p_actor,p_clinic,false) then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_clinic::text,1));
 select * into c from whatsapp_private.connections where clinic_id=p_clinic;
 if not found then raise exception 'Conecte o WhatsApp da clínica antes de enviar'; end if;
 select * into m from public.messages where id=p_message and clinic_id=p_clinic for update;
 if not found or m.status<>'Pendente' or m.whatsapp_status is not null then raise exception 'Mensagem indisponível ou já processada'; end if;
 select * into p from public.patients where id=m.patient_id and clinic_id=p_clinic for update;
 if not found or not p.whatsapp_opt_in or not p.consent or p.whatsapp_opt_in_at is null or p.whatsapp_phone is null then raise exception 'Paciente sem telefone ou autorização específica de WhatsApp'; end if;
 template_name:=c.templates ->> (case m.type when 'Confirmação' then 'confirmation' when 'Remarcação' then 'confirmation' when 'Lembrete' then 'reminder' when 'Convite de retorno' then 'return' when 'Mensagem administrativa' then 'administrative' else '' end);
 if template_name is null or template_name='' then raise exception 'Configure um modelo aprovado para este tipo de mensagem'; end if;
 if (select count(*) from whatsapp_private.dispatches where clinic_id=p_clinic and created_at>now()-interval '1 minute')>=20 then raise exception 'Limite temporário de envios atingido'; end if;
 if (select count(*) from whatsapp_private.dispatches where clinic_id=p_clinic and created_at>now()-interval '1 day')>=500 then raise exception 'Limite diário de envios atingido'; end if;
 select decrypted_secret into secret from vault.decrypted_secrets where id=c.vault_id;
 if secret is null then raise exception 'Conexão inválida'; end if;
 insert into whatsapp_private.dispatches(message_id,clinic_id,status) values(p_message,p_clinic,'Enviando');
 update public.messages set whatsapp_status='Enviando' where id=p_message and clinic_id=p_clinic;
 return jsonb_build_object('token',secret,'phoneNumberId',c.phone_number_id,'recipient',p.whatsapp_phone,'template',template_name,'language',c.language);
end $$;
create or replace function public.wa_dispatch_finish(p_clinic uuid,p_message uuid,p_status text,p_meta_id text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_status not in ('Aceita pela Meta','Falhou','Resultado incerto') then raise exception 'Status inválido'; end if;
 update whatsapp_private.dispatches set status=p_status,meta_id=p_meta_id,finished_at=now() where message_id=p_message and clinic_id=p_clinic and status='Enviando';
 if not found then return false; end if;
 update public.messages set whatsapp_status=p_status where id=p_message and clinic_id=p_clinic;
 return true;
end $$;
revoke execute on function public.wa_config_get(uuid,uuid),public.wa_config_save(uuid,uuid,text,text,text,text,text,jsonb),public.wa_config_disconnect(uuid,uuid),public.wa_dispatch_reserve(uuid,uuid,uuid),public.wa_dispatch_finish(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wa_config_get(uuid,uuid),public.wa_config_save(uuid,uuid,text,text,text,text,text,jsonb),public.wa_config_disconnect(uuid,uuid),public.wa_dispatch_reserve(uuid,uuid,uuid),public.wa_dispatch_finish(uuid,uuid,text,text) to service_role;
