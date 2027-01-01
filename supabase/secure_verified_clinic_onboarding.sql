create or replace function public.create_clinic(clinic_name text, clinic_plan text, clinic_phone text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); new_id uuid;
begin
  if caller is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Entre em uma conta verificada'; end if;
  if not exists (select 1 from auth.users where id=caller and email_confirmed_at is not null) then raise exception 'Confirme seu e-mail'; end if;
  if exists (select 1 from public.platform_admins where user_id=caller) then raise exception 'Administradores devem usar o painel administrativo'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));
  select clinic_id into new_id from public.memberships where user_id=caller;
  if new_id is not null then return new_id; end if;
  insert into public.clinics (name, plan, phone) values (trim(clinic_name), clinic_plan, clinic_phone) returning id into new_id;
  insert into public.memberships (user_id, clinic_id, role) values (caller, new_id, 'Gestor');
  insert into public.units (clinic_id,name,address) values (new_id,'Unidade principal','');
  insert into public.automations (clinic_id,key,name,trigger_when,enabled) values
  (new_id,'confirm','Confirmação de consulta','Ao agendar',true),
  (new_id,'remind','Lembrete de consulta','24 horas antes',true),
  (new_id,'return','Convite de retorno','Na data de retorno',false);
  return new_id;
end $$;
revoke execute on function public.create_clinic(text,text,text) from public, anon;
grant execute on function public.create_clinic(text,text,text) to authenticated;
