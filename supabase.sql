-- Efraimmed - schema de controle (Supabase/Postgres)
-- Rode no SQL Editor do Supabase.

create table if not exists public.clinics (
  id text primary key check (id ~ '^[a-f0-9]{32,64}$'),
  key_hash text not null,
  name text not null,
  plan text not null check (plan in ('Essencial','Profissional','Clínica Pro','Enterprise')),
  status text not null default 'Pendente' check (status in ('Ativa','Suspensa','Pendente')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  trial_requested_at timestamptz,
  trial_ends_at timestamptz,
  trial_activated_at timestamptz,
  requested_plan text,
  subscription_request jsonb,
  subscription_confirmed_at timestamptz,
  units integer not null default 0 check (units between 0 and 100000),
  staff integer not null default 0 check (staff between 0 and 100000),
  last_seen_at timestamptz,
  registration jsonb
);
create index if not exists clinics_status_seen_idx on public.clinics (status, last_seen_at desc);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  action text not null,
  clinic_id text references public.clinics(id) on delete set null,
  clinic_name text
);
create index if not exists audit_logs_time_idx on public.audit_logs (occurred_at desc);

create table if not exists public.leads (
  id uuid primary key,
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,
  audience text not null,
  plan text,
  intent text not null check (intent in ('trial','contact')),
  status text not null default 'Novo' check (status in ('Novo','Em contato','Concluído')),
  consent boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key,
  clinic_id text not null references public.clinics(id) on delete cascade,
  clinic_name text not null,
  category text not null,
  subject text not null,
  message text not null,
  status text not null default 'Aberto' check (status in ('Aberto','Em atendimento','Resolvido')),
  reply text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tickets_clinic_idx on public.support_tickets (clinic_id, created_at desc);

create table if not exists public.password_recoveries (
  id uuid primary key,
  email text not null,
  name text not null,
  clinic text,
  phone text,
  message text,
  status text not null default 'Novo' check (status in ('Novo','Em atendimento','Concluído')),
  note text not null default '',
  consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- rate limit persistente (recuperação de senha)
create table if not exists public.rate_limits (
  id bigint generated always as identity primary key,
  ip text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limits_lookup_idx on public.rate_limits (action, ip, created_at desc);

-- RLS: ligado. Sem policies = acesso negado para anon/auth.
-- O backend usa a service_role key (bypassa RLS) — NUNCA exponha no frontend.
alter table public.clinics enable row level security;
alter table public.audit_logs enable row level security;
alter table public.leads enable row level security;
alter table public.support_tickets enable row level security;
alter table public.password_recoveries enable row level security;
alter table public.rate_limits enable row level security;

-- (Opcional, se um dia usar anon key no cliente, crie policies restritivas por auth.uid()/clinic_id)
