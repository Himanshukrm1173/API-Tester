-- Phase 1: Core schema for API Key Tester
-- Tables: providers, capabilities, test_assets, sample_prompts

create extension if not exists pgcrypto with schema extensions;

-- 1. providers
create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  base_url text not null,
  auth_type text not null check (auth_type in ('bearer', 'api_key_header', 'query_param', 'none')),
  auth_header_name text,
  docs_url text not null,
  -- Explicitly separates consumer subscriptions (e.g. ChatGPT Plus/Pro) from direct API access
  free_offer_type text not null check (free_offer_type in ('api_access', 'consumer_subscription', 'none')),
  free_offer_note text not null,
  offer_status text not null check (offer_status in ('active', 'conditional', 'paid_only', 'expired', 'unknown')),
  source_url text not null,
  last_verified date not null,
  created_at timestamptz not null default now()
);

create index if not exists providers_name_idx on public.providers (name);

-- 2. capabilities
create table if not exists public.capabilities (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  key text not null,
  label text not null,
  method text check (method is null or method in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')),
  path text,
  request_template jsonb,
  success_rule jsonb,
  cost_warning boolean not null default false,
  asset_type text check (asset_type is null or asset_type in ('image', 'audio', 'video', 'document')),
  async_job boolean not null default false,
  poll_path text,
  source_url text,
  confirmation_note text,
  created_at timestamptz not null default now(),
  constraint capabilities_provider_key_unique unique (provider_id, key)
);

create index if not exists capabilities_provider_id_idx on public.capabilities (provider_id);

-- 3. test_assets
create table if not exists public.test_assets (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('image', 'audio', 'video')),
  storage_path text not null unique,
  duration_sec numeric(6, 2),
  mime text not null,
  description text not null,
  created_at timestamptz not null default now()
);

-- 4. sample_prompts
create table if not exists public.sample_prompts (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('factual', 'reasoning', 'decision-making', 'coding', 'summarization')),
  prompt text not null unique,
  created_at timestamptz not null default now()
);

-- Privileges & Row Level Security: public SELECT only, zero public writes
grant usage on schema public to anon, authenticated;

revoke all on public.providers from public, anon, authenticated;
revoke all on public.capabilities from public, anon, authenticated;
revoke all on public.test_assets from public, anon, authenticated;
revoke all on public.sample_prompts from public, anon, authenticated;

grant select on public.providers to anon, authenticated;
grant select on public.capabilities to anon, authenticated;
grant select on public.test_assets to anon, authenticated;
grant select on public.sample_prompts to anon, authenticated;

alter table public.providers enable row level security;
alter table public.capabilities enable row level security;
alter table public.test_assets enable row level security;
alter table public.sample_prompts enable row level security;

drop policy if exists "providers_public_select" on public.providers;
create policy "providers_public_select"
  on public.providers
  for select
  to anon, authenticated
  using (true);

drop policy if exists "capabilities_public_select" on public.capabilities;
create policy "capabilities_public_select"
  on public.capabilities
  for select
  to anon, authenticated
  using (true);

drop policy if exists "test_assets_public_select" on public.test_assets;
create policy "test_assets_public_select"
  on public.test_assets
  for select
  to anon, authenticated
  using (true);

drop policy if exists "sample_prompts_public_select" on public.sample_prompts;
create policy "sample_prompts_public_select"
  on public.sample_prompts
  for select
  to anon, authenticated
  using (true);
