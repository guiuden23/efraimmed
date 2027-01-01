-- Synthetic test: all fixture changes are rolled back inside a subtransaction.
do $$
declare
 u1 uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid();
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
 unit1 uuid:=gen_random_uuid(); unit2 uuid:=gen_random_uuid();
 pt1 uuid:=gen_random_uuid(); pt2 uuid:=gen_random_uuid();
begin
 begin
  insert into auth.users(id,email,email_confirmed_at) values(u1,u1||'@example.invalid',now()),(u2,u2||'@example.invalid',now());
  insert into public.clinics(id,name,status,plan,trial_ends_at) values(c1,'TESTE A','Ativa','Profissional',now()+interval '1 day'),(c2,'TESTE B','Ativa','Profissional',now()+interval '1 day');
  insert into public.memberships(user_id,clinic_id,role) values(u1,c1,'Gestor'),(u2,c2,'Gestor');
  insert into public.units(id,clinic_id,name) values(unit1,c1,'Teste A'),(unit2,c2,'Teste B');
  insert into public.patients(id,clinic_id,unit_id,name) values(pt1,c1,unit1,'Paciente fictício A'),(pt2,c2,unit2,'Paciente fictício B');
  perform set_config('request.jwt.claims',json_build_object('sub',u1,'role','authenticated','is_anonymous',false)::text,true);
  execute 'set local role authenticated';
  if (select count(*) from public.patients where id in (pt1,pt2))<>1 then raise exception 'FALHA leitura entre clínicas'; end if;
  if exists(select 1 from public.patients where id=pt2) then raise exception 'FALHA vazamento de paciente'; end if;
  update public.patients set name='Teste alterado' where id=pt2;
  if found then raise exception 'FALHA alteração entre clínicas'; end if;
  begin
   insert into public.patients(clinic_id,unit_id,name) values(c2,unit2,'Teste bloqueio');
   raise exception 'FALHA inserção entre clínicas';
  exception when insufficient_privilege then null; end;
  begin
   insert into public.security_audit(event_table,event_action) values('falso','INSERT');
   raise exception 'FALHA auditoria alterável';
  exception when insufficient_privilege then null; end;
  if not exists(select 1 from public.security_audit where clinic_id=c1 and event_table='patients') then raise exception 'FALHA auditoria ausente'; end if;
  if exists(select 1 from public.security_audit where clinic_id=c2) then raise exception 'FALHA auditoria entre clínicas'; end if;
  begin
   perform public.wa_config_get(u1,c1);
   raise exception 'FALHA RPC WhatsApp acessível pelo cliente';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='ZX001',message='rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $$;
select 'PASS — isolamento de leitura, escrita e auditoria; RPC WhatsApp bloqueada; fixtures revertidas' as result;
