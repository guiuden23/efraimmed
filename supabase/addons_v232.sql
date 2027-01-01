-- Paid extras: requests are separate from subscriptions and cannot self-approve.
begin;
alter table public.clinics add column if not exists whatsapp_addon_active boolean not null default false;
alter table public.clinics add column if not exists extra_professionals integer not null default 0 check (extra_professionals>=0);
alter table public.clinics add column if not exists extra_units integer not null default 0 check (extra_units>=0);
alter table public.clinics add column if not exists addon_revision bigint not null default 0;
create table if not exists public.addon_requests (
 id uuid primary key default gen_random_uuid(),
 clinic_id uuid not null references public.clinics(id) on delete cascade,
 kind text not null check(kind in ('whatsapp','professional','unit','implementation')),
 quantity integer not null default 1 check(quantity between 1 and 20),
 status text not null default 'Pendente' check(status in ('Pendente','Aprovada','Recusada','Desativada')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 note text check(length(note)<=500),
 check(kind in ('professional','unit') or quantity=1)
);
create unique index if not exists addon_one_pending on public.addon_requests(clinic_id,kind) where status='Pendente';
create index if not exists addon_clinic_idx on public.addon_requests(clinic_id,created_at desc);
alter table public.addon_requests enable row level security;
revoke all on public.addon_requests from public,anon,authenticated;
grant select on public.addon_requests to authenticated;
grant insert (clinic_id,kind,quantity) on public.addon_requests to authenticated;
create policy addon_read on public.addon_requests for select to authenticated
 using (private.is_admin() or private.role_in(clinic_id)='Gestor');
create policy addon_request on public.addon_requests for insert to authenticated with check (
 private.role_in(clinic_id)='Gestor' and status='Pendente' and decided_at is null and note is null
 and exists(select 1 from public.clinics c where c.id=clinic_id and c.archived_at is null and
   (kind<>'whatsapp' or (c.plan<>'Enterprise' and not c.whatsapp_addon_active)) and
   (kind<>'unit' or c.plan in ('Clínica Pro','Enterprise')))
);
-- Clinic-facing writes cannot set commercial entitlements.
create or replace function private.guard_addons_v232()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not private.is_admin() and
 (new.whatsapp_addon_active,new.extra_professionals,new.extra_units,new.addon_revision)
 is distinct from (old.whatsapp_addon_active,old.extra_professionals,old.extra_units,old.addon_revision)
 then raise exception 'Apenas a administração pode alterar adicionais contratados' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function private.guard_addons_v232() from public,anon,authenticated;
drop trigger if exists guard_addons_v232 on public.clinics;
create trigger guard_addons_v232 before update on public.clinics for each row execute function private.guard_addons_v232();
-- Decision is atomic, locked and restricted to verified platform administrators.
create or replace function private.admin_addon_decide_v232(p_id uuid,p_action text,p_paid boolean,p_note text)
returns text language plpgsql security definer set search_path='' as $$
declare r public.addon_requests%rowtype; c public.clinics%rowtype; decision text;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acesso administrativo restrito' using errcode='42501'; end if;
 if p_action not in ('approve','reject','disable') or length(coalesce(p_note,''))>500 then raise exception 'Decisão inválida'; end if;
 select * into r from public.addon_requests where id=p_id for update;
 if not found then raise exception 'Solicitação não encontrada'; end if;
 select * into c from public.clinics where id=r.clinic_id for update;
 if c.archived_at is not null then raise exception 'Cadastro arquivado'; end if;
 if p_action='disable' then
   if r.kind<>'whatsapp' or r.status<>'Aprovada' or not c.whatsapp_addon_active then raise exception 'Adicional indisponível para desativação'; end if;
   update public.clinics set whatsapp_addon_active=false,addon_revision=addon_revision+1 where id=c.id;
   decision:='Desativada';
 else
   if r.status<>'Pendente' then raise exception 'Solicitação já analisada'; end if;
   if p_action='approve' then
     if p_paid is distinct from true then raise exception 'Confirme o pagamento e a contratação antes de aprovar'; end if;
     if c.status<>'Ativa' or (c.subscription_confirmed_at is null and coalesce(c.trial_ends_at,'-infinity'::timestamptz)<=now()) then raise exception 'Clínica sem acesso ativo'; end if;
     if r.kind='whatsapp' and (c.whatsapp_addon_active or c.plan='Enterprise') then raise exception 'WhatsApp já incluído ou ativo'; end if;
     if r.kind='unit' and c.plan not in ('Clínica Pro','Enterprise') then raise exception 'Plano atual não elegível para unidade adicional'; end if;
     update public.clinics set whatsapp_addon_active=case when r.kind='whatsapp' then true else whatsapp_addon_active end,
       extra_professionals=extra_professionals+case when r.kind='professional' then r.quantity else 0 end,
       extra_units=extra_units+case when r.kind='unit' then r.quantity else 0 end,addon_revision=addon_revision+1 where id=c.id;
     decision:='Aprovada';
   else
     update public.clinics set addon_revision=addon_revision+1 where id=c.id;
     decision:='Recusada';
   end if;
 end if;
 update public.addon_requests set status=decision,decided_at=statement_timestamp(),note=nullif(trim(coalesce(p_note,'')),'') where id=r.id;
 insert into public.admin_log(clinic_id,action) values(c.id,'Adicional '||r.kind||': '||decision||' (qtd. '||r.quantity||')');
 return decision;
end $$;
revoke all on function private.admin_addon_decide_v232(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function private.admin_addon_decide_v232(uuid,text,boolean,text) to authenticated;
create or replace function public.admin_addon_decide_v232(p_id uuid,p_action text,p_paid boolean,p_note text)
returns text language sql security invoker set search_path='' as $$select private.admin_addon_decide_v232(p_id,p_action,p_paid,p_note)$$;
revoke all on function public.admin_addon_decide_v232(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.admin_addon_decide_v232(uuid,text,boolean,text) to authenticated;
-- The approved WhatsApp extra grants the messaging module without unlocking finance, assistant or returns.
create or replace function private.whatsapp_access_v232(cid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select private.role_in(cid) is not null and exists(select 1 from public.clinics where id=cid and archived_at is null and (plan in ('Profissional','Clínica Pro','Enterprise') or whatsapp_addon_active))
$$;
revoke all on function private.whatsapp_access_v232(uuid) from public,anon,authenticated;
grant execute on function private.whatsapp_access_v232(uuid) to authenticated;
alter policy plan_v230 on public.messages using (private.whatsapp_access_v232(clinic_id)) with check (private.whatsapp_access_v232(clinic_id));
alter policy plan_v230 on public.automations using (private.whatsapp_access_v232(clinic_id)) with check (private.whatsapp_access_v232(clinic_id));
create or replace function whatsapp_private.authorize(p_actor uuid,p_clinic uuid,p_manage boolean)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.memberships m join public.clinics c on c.id=m.clinic_id
 where m.user_id=p_actor and c.id=p_clinic and c.status='Ativa' and c.archived_at is null
 and (c.subscription_confirmed_at is not null or c.trial_ends_at>now())
 and (c.plan in ('Profissional','Clínica Pro','Enterprise') or c.whatsapp_addon_active)
 and (m.role='Gestor' or (not p_manage and m.role='Recepção')))
$$;
-- Existing WhatsApp Edge/RPC operations authenticate the caller first, then use
-- the server-only service role; explicit grants are necessary on opt-in projects.
grant select on public.memberships,public.clinics,public.messages,public.patients to service_role;
grant update (whatsapp_status) on public.messages to service_role;
grant update (id) on public.patients to service_role;
-- Unit and active-professional limits include the quantities paid and approved.
create or replace function private.guard_capacity_v232()
returns trigger language plpgsql security definer set search_path='' as $$
declare c public.clinics%rowtype; cap int; used int;
begin
 if tg_table_name='staff' then
   if new.role<>'Médico' or not new.active then return new; end if;
   if tg_op='UPDATE' and old.role='Médico' and old.active and old.clinic_id=new.clinic_id then return new; end if;
 else
   if tg_op='UPDATE' and old.clinic_id=new.clinic_id then return new; end if;
 end if;
 select * into c from public.clinics where id=new.clinic_id for update;
 if not found or c.plan='Enterprise' then return new; end if;
 if tg_table_name='staff' then
   cap:=case c.plan when 'Essencial' then 1 when 'Profissional' then 5 else 15 end +c.extra_professionals;
   select count(*) into used from public.staff where clinic_id=c.id and role='Médico' and active;
 else
   cap:=case when c.plan='Clínica Pro' then 3+c.extra_units else 1 end;
   select count(*) into used from public.units where clinic_id=c.id;
 end if;
 if used>=cap then raise exception 'Limite contratado atingido. Solicite um adicional à administração'; end if;
 return new;
end $$;
revoke all on function private.guard_capacity_v232() from public,anon,authenticated;
create trigger guard_capacity_v232 before insert or update on public.staff for each row execute function private.guard_capacity_v232();
create trigger guard_capacity_v232 before insert or update on public.units for each row execute function private.guard_capacity_v232();
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='addon_requests') then alter publication supabase_realtime add table public.addon_requests; end if;
end $$;
commit;
