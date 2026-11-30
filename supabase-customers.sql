-- Biematic klanten: onboardingstap en CPA
-- Voer dit één keer uit in de Supabase SQL editor.
-- Bewust minimaal: geen e-mailadres en NOOIT MT5-gegevens of wachtwoorden.

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  broker text not null,
  onboarding_step int not null check (onboarding_step between 1 and 10),
  cpa_status text not null default 'geen' check (cpa_status in ('geen', 'bevestigd', 'uitbetaald')),
  cpa_amount numeric(10,2) not null default 0 check (cpa_amount >= 0),
  cpa_paid_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS aan zonder policies: de publieke anon-rol kan niets lezen of schrijven.
alter table customers enable row level security;
revoke all on public.customers from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.customers to service_role;
