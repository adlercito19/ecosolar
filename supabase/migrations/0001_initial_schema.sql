-- =============================================================================
-- EcoSolar Platform — Initial Supabase (PostgreSQL) Schema
-- Multi-tenant (company_id) with strict Row Level Security (RLS)
-- Roles: ADMIN, INGENIERO, TECNICO, VENDEDOR
-- =============================================================================

create extension if not exists "pgcrypto";

-- ─── Private helper schema (non-exposed to PostgREST Data API) ───────────────
create schema if not exists private;

-- ─── 1. Companies & Profiles ─────────────────────────────────────────────────
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  ruc varchar(11),
  logo_url text,
  pen_per_usd numeric(8, 4) not null default 3.7500,
  igv_rate numeric(5, 4) not null default 0.1800,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('ADMIN', 'INGENIERO', 'TECNICO', 'VENDEDOR')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_company_idx on public.profiles (company_id);

-- Helper functions inside private schema (never exposed as public RPC)
create or replace function private.my_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select company_id from public.profiles where id = (select auth.uid()) and active = true limit 1;
$$;

create or replace function private.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid()) and active = true limit 1;
$$;

-- ─── 2. Suppliers, Products & Price History ──────────────────────────────────
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  ruc varchar(11),
  default_currency text not null default 'USD' check (default_currency in ('USD', 'PEN')),
  includes_igv_default boolean not null default false,
  store_url text,
  column_mapping jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name)
);

create index if not exists suppliers_company_idx on public.suppliers (company_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  category text not null check (category in (
    'PV_MODULE', 'INVERTER', 'BATTERY', 'CHARGE_CONTROLLER', 'PUMP',
    'PUMP_VFD', 'LIGHTING', 'KIT', 'WATER_HEATER', 'STRUCTURE',
    'CABLE', 'PROTECTION', 'HARDWARE', 'ACCESSORY', 'SERVICE', 'OTHER'
  )),
  name text not null,
  brand text,
  model text,
  unit text not null default 'und',
  specs jsonb not null default '{}'::jsonb,
  datasheet_url text,
  notes text,
  match_key text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_company_cat_idx on public.products (company_id, category);
create index if not exists products_company_key_idx on public.products (company_id, match_key);

create table if not exists public.supplier_products (
  company_id uuid not null references public.companies(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  supplier_sku text,
  supplier_sku_key text,
  available boolean,
  available_checked_at timestamptz,
  primary key (supplier_id, product_id)
);

create index if not exists supplier_products_company_idx
  on public.supplier_products (company_id, supplier_id, supplier_sku_key);

-- Append-only supplier cost history (hidden from TECNICO role via RLS)
create table if not exists public.prices (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  currency text not null check (currency in ('USD', 'PEN')),
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  includes_igv boolean not null default false,
  valid_from date not null default current_date,
  source text not null check (source in ('EXCEL', 'CSV', 'PDF', 'WEB', 'MANUAL', 'COMPRA')),
  stock integer,
  created_at timestamptz not null default now()
);

create index if not exists prices_lookup_idx
  on public.prices (company_id, product_id, supplier_id, valid_from desc);
create index if not exists prices_supplier_idx
  on public.prices (company_id, supplier_id);

-- ─── 3. Clients & Offline-First Field Visits ─────────────────────────────────
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  doc_type text check (doc_type in ('DNI', 'RUC', 'CE')),
  doc_number varchar(15),
  name text not null,
  phone varchar(30),
  email text,
  address text,
  department text,
  province text,
  district text,
  notes text,
  source text check (source in ('CAMPANA', 'REFERIDO', 'TIENDA', 'OTRO')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists clients_doc_uq
  on public.clients (company_id, doc_type, doc_number)
  where doc_type is not null and doc_number is not null;
create index if not exists clients_name_idx on public.clients (company_id, name);

create table if not exists public.visits (
  -- Text ID so mobile clients can generate deterministic IDs offline
  id text primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null default '',
  system_type text not null check (system_type in ('ON_GRID', 'OFF_GRID', 'HYBRID', 'PUMPING', 'DC_SMALL')),
  status text not null default 'BORRADOR' check (status in ('BORRADOR', 'COMPLETA', 'DISENADA', 'COTIZADA')),
  latitude double precision,
  longitude double precision,
  altitude_m double precision,
  department text,
  province text,
  district text,
  data jsonb not null default '{}'::jsonb,
  sync_version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists visits_company_updated_idx on public.visits (company_id, updated_at desc);
create index if not exists visits_client_idx on public.visits (company_id, client_id);

create table if not exists public.visit_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  visit_id text not null references public.visits(id) on delete cascade,
  kind text not null default 'GENERAL' check (kind in ('TECHO', 'TABLERO', 'MEDIDOR', 'RECIBO', 'POZO', 'EQUIPOS', 'GENERAL')),
  storage_path text not null,
  caption text,
  latitude double precision,
  longitude double precision,
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists visit_photos_visit_idx on public.visit_photos (company_id, visit_id);

-- ─── 4. Quotes (Turnkey & Equipment-Only + 9:16 Presentation + Schematic) ──────
create table if not exists public.doc_sequences (
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null,
  year integer not null,
  last integer not null default 0,
  primary key (company_id, kind, year)
);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  number integer not null,
  year integer not null,
  code text not null,
  kind text not null default 'DISENO' check (kind in ('DISENO', 'LISTA')),
  mode text not null default 'LLAVE_EN_MANO' check (mode in ('LLAVE_EN_MANO', 'SOLO_EQUIPOS')),
  visit_id text references public.visits(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  option_key text not null default 'A' check (option_key in ('A', 'B', 'C')),
  version integer not null default 1,
  status text not null default 'EMITIDA' check (status in ('BORRADOR', 'EMITIDA', 'ACEPTADA', 'RECHAZADA', 'ANULADA')),
  issue_date date not null default current_date,
  valid_until date not null default (current_date + interval '15 days')::date,
  currency text not null default 'PEN' check (currency in ('PEN', 'USD')),
  pen_per_usd numeric(8, 4) not null default 3.7500,
  discount_pct numeric(5, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  promo_label text,
  subtotal numeric(12, 2) not null default 0,
  vat numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  pdf_data jsonb not null default '{}'::jsonb,
  presentation_data jsonb not null default '{}'::jsonb,
  schematic_data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code)
);

create index if not exists quotes_company_status_idx on public.quotes (company_id, status);
create index if not exists quotes_visit_idx on public.quotes (company_id, visit_id);
create index if not exists quotes_client_idx on public.quotes (company_id, client_id);

-- Separate table for internal margins & supplier costs so TECNICO cannot read it
create table if not exists public.quote_internal_costs (
  quote_id uuid primary key references public.quotes(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  total_cost_pen numeric(12, 2) not null default 0,
  gross_margin_pen numeric(12, 2) not null default 0,
  gross_margin_pct numeric(6, 2) not null default 0,
  breakdown jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists quote_internal_costs_company_idx on public.quote_internal_costs (company_id);

-- ─── 5. Row Level Security (RLS) ─────────────────────────────────────────────
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.supplier_products enable row level security;
alter table public.prices enable row level security;
alter table public.clients enable row level security;
alter table public.visits enable row level security;
alter table public.visit_photos enable row level security;
alter table public.doc_sequences enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_internal_costs enable row level security;

create policy "companies_select_own" on public.companies
  for select to authenticated
  using (id = (select private.my_company_id()));

create policy "companies_update_admin" on public.companies
  for update to authenticated
  using (id = (select private.my_company_id()) and (select private.my_role()) = 'ADMIN')
  with check (id = (select private.my_company_id()) and (select private.my_role()) = 'ADMIN');

create policy "profiles_select_company" on public.profiles
  for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "profiles_update_self_or_admin" on public.profiles
  for update to authenticated
  using (
    company_id = (select private.my_company_id())
    and (id = (select auth.uid()) or (select private.my_role()) = 'ADMIN')
  )
  with check (
    company_id = (select private.my_company_id())
    and (id = (select auth.uid()) or (select private.my_role()) = 'ADMIN')
  );

create policy "suppliers_select_company" on public.suppliers
  for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "suppliers_write_managers" on public.suppliers
  for all to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'));

create policy "products_select_company" on public.products
  for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "products_write_managers" on public.products
  for all to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'));

create policy "supplier_products_select_company" on public.supplier_products
  for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "supplier_products_write_managers" on public.supplier_products
  for all to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('ADMIN', 'INGENIERO'));

-- Prices (supplier costs): STRICTLY hidden from TECNICO role
create policy "prices_select_no_tecnico" on public.prices
  for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('ADMIN', 'INGENIERO', 'VENDEDOR')
  );

create policy "prices_write_managers" on public.prices
  for all to authenticated
  using (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('ADMIN', 'INGENIERO')
  )
  with check (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('ADMIN', 'INGENIERO')
  );

create policy "clients_company_all" on public.clients
  for all to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

create policy "visits_company_all" on public.visits
  for all to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

create policy "visit_photos_company_all" on public.visit_photos
  for all to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

create policy "doc_sequences_company_all" on public.doc_sequences
  for all to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

create policy "quotes_company_all" on public.quotes
  for all to authenticated
  using (company_id = (select private.my_company_id()))
  with check (company_id = (select private.my_company_id()));

create policy "quote_internal_costs_no_tecnico" on public.quote_internal_costs
  for all to authenticated
  using (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('ADMIN', 'INGENIERO')
  )
  with check (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('ADMIN', 'INGENIERO')
  );

-- ─── 6. Storage Buckets ──────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('visit-photos', 'visit-photos', false), ('datasheets', 'datasheets', false)
on conflict (id) do nothing;

create policy "visit_photos_storage_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select private.my_company_id())::text);

create policy "visit_photos_storage_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select private.my_company_id())::text);

create policy "visit_photos_storage_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select private.my_company_id())::text)
  with check (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select private.my_company_id())::text);

create policy "datasheets_storage_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'datasheets' and (storage.foldername(name))[1] = (select private.my_company_id())::text);

create policy "datasheets_storage_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'datasheets' and (storage.foldername(name))[1] = (select private.my_company_id())::text);

create policy "datasheets_storage_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'datasheets' and (storage.foldername(name))[1] = (select private.my_company_id())::text)
  with check (bucket_id = 'datasheets' and (storage.foldername(name))[1] = (select private.my_company_id())::text);
