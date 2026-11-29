-- GLOBMUSIC Plus: base de datos de cuentas y miembros (Supabase / Postgres).
-- Se ejecuta una vez en el editor SQL del proyecto de Supabase.

-- Estado de la membresía de cada cuenta. Solo el servidor (webhook de Polar) escribe aquí.
create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  status text not null default 'none',          -- active, trialing, past_due, canceled, revoked...
  plus boolean not null default false,          -- true = tiene GLOBMUSIC Plus activo
  polar_customer_id text,
  polar_subscription_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.members enable row level security;
drop policy if exists "Cada persona ve su membresía" on public.members;
create policy "Cada persona ve su membresía" on public.members
  for select to authenticated using ((select auth.uid()) = user_id);

-- Registro de cada aviso de Polar, una sola vez por aviso. Respaldo para la contabilidad.
create table if not exists public.billing_events (
  id text primary key,                          -- webhook-id de Polar
  type text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null
);
alter table public.billing_events enable row level security;  -- sin políticas: solo el servidor lo lee y escribe

-- Listas y viajes guardados (función de GLOBMUSIC Plus).
create table if not exists public.saved_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'lista' check (kind in ('lista', 'viaje')),
  title text not null check (char_length(title) between 1 and 120),
  items jsonb not null default '[]'::jsonb,     -- IDs de fichas del mapa
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists saved_lists_user_idx on public.saved_lists (user_id);
alter table public.saved_lists enable row level security;
drop policy if exists "Listas propias de miembros Plus" on public.saved_lists;
create policy "Listas propias de miembros Plus" on public.saved_lists
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.members m where m.user_id = (select auth.uid()) and m.plus)
  );
