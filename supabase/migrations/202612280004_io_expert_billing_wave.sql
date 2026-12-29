-- =============================================================================
-- IO EXPERT — Migration 0004 : Licences, Abonnements et Paiements Wave sécurisés
-- À exécuter APRÈS 202612280001, 202612280002 et 202612280003.
-- =============================================================================

-- 1. Enrichissement de la table subscriptions (suivi licence, expiration, renouvellement)
alter table if exists public.subscriptions
  add column if not exists license_key text,
  add column if not exists auto_renew boolean not null default false,
  add column if not exists verified_at timestamptz;

create unique index if not exists idx_subscriptions_license_key
  on public.subscriptions (license_key)
  where license_key is not null;

-- 2. Enrichissement de la table payments (reçus, référence client, motif d’échec)
alter table if exists public.payments
  add column if not exists plan_code text not null default 'pro' check (plan_code in ('free', 'pro', 'premium')),
  add column if not exists billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  add column if not exists client_reference text,
  add column if not exists receipt_number text,
  add column if not exists failure_reason text,
  add column if not exists verified_by_server boolean not null default false;

create unique index if not exists idx_payments_client_reference
  on public.payments (client_reference)
  where client_reference is not null;

create index if not exists idx_payments_owner_created
  on public.payments (owner_id, created_at desc);

-- 3. Table d'idempotence des webhooks Wave (accès service_role uniquement)
create table if not exists public.wave_webhook_events (
  event_id text primary key,
  event_type text not null,
  checkout_id text,
  signature_verified boolean not null default true,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default timezone('utc', now())
);

alter table public.wave_webhook_events enable row level security;
-- Aucune politique publique/authentifiée : seul le backend service_role lit/écrit ici.

-- 4. Verrouillage RLS : lecture seule côté client pour subscriptions & payments
-- Toute activation ou mise à jour de licence doit passer par le serveur vérifiant Wave.
drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own"
  on public.subscriptions for select
  using (auth.uid() = owner_id);

drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own"
  on public.payments for select
  using (auth.uid() = owner_id);
