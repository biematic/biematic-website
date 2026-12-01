-- Biematic CPA-historie (jan 2025 – nu), geïmporteerd uit de affiliate-sheet.
-- Voer dit één keer uit in de Supabase SQL editor, vóór het importbestand met de data.
-- Bevat namen en e-mailadressen, NOOIT MT5-gegevens of wachtwoorden.
-- De data zelf staat bewust niet in deze repo.

create table if not exists cpa_history (
  id uuid primary key default gen_random_uuid(),
  account_id text,                         -- broker-account, bv. vantagefx-123 (leeg als onbekend)
  name text not null,
  email text,
  broker text,
  registered_on date,                      -- eerste bekende datum van het account
  cpa_status text not null check (cpa_status in ('geen', 'lots_opened', 'pending', 'triggered', 'teruggedraaid')),
  cpa_amount numeric(10,2) not null default 0,
  paid text not null default 'onbekend' check (paid in ('betaald', 'niet betaald', 'onbekend')),
  event_date date,                         -- datum van de CPA-regel
  source text not null default 'excel-import',
  created_at timestamptz not null default now()
);

create index if not exists cpa_history_event_date_idx on cpa_history (event_date);

-- RLS aan zonder policies: de publieke anon-rol kan niets lezen of schrijven.
alter table cpa_history enable row level security;
revoke all on public.cpa_history from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.cpa_history to service_role;
