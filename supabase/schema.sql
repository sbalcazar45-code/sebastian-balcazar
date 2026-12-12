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
-- Momento del último cambio según Polar (modified_at de la suscripción). Ordena los avisos.
alter table public.members add column if not exists polar_modified_at timestamptz;
alter table public.members enable row level security;
drop policy if exists "Cada persona ve su membresía" on public.members;
create policy "Cada persona ve su membresía" on public.members
  for select to authenticated using ((select auth.uid()) = user_id);

-- Escribe la membresía desde el webhook solo si el aviso no es más antiguo que lo guardado.
-- Polar no garantiza el orden: sin esto, un "updated" viejo podría reactivar una suscripción revocada.
-- También evita que el cierre de una suscripción antigua le quite Plus a quien tiene otra activa.
-- Devuelve true si escribió, false si descartó el aviso.
create or replace function public.upsert_member(m jsonb) returns boolean
language sql security invoker set search_path = '' as $$
  with up as (
    insert into public.members as t (user_id, email, status, plus, polar_customer_id, polar_subscription_id,
                                     current_period_end, cancel_at_period_end, polar_modified_at, updated_at)
    values ((m->>'user_id')::uuid, m->>'email', coalesce(m->>'status', 'unknown'), coalesce((m->>'plus')::boolean, false),
            m->>'polar_customer_id', m->>'polar_subscription_id', (m->>'current_period_end')::timestamptz,
            coalesce((m->>'cancel_at_period_end')::boolean, false), (m->>'polar_modified_at')::timestamptz, now())
    on conflict (user_id) do update set
      email = coalesce(excluded.email, t.email),
      status = excluded.status,
      plus = excluded.plus,
      polar_customer_id = coalesce(excluded.polar_customer_id, t.polar_customer_id),
      polar_subscription_id = excluded.polar_subscription_id,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      polar_modified_at = excluded.polar_modified_at,
      updated_at = now()
    where (t.polar_modified_at is null or excluded.polar_modified_at >= t.polar_modified_at)
      and not (t.plus and not excluded.plus and t.polar_subscription_id is distinct from excluded.polar_subscription_id)
    returning 1
  )
  select exists (select 1 from up);
$$;
-- Solo el servidor (service_role) puede llamarla; la API pública de Supabase no.
revoke execute on function public.upsert_member(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_member(jsonb) to service_role;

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

-- Lista de espera de GLOBMUSIC Plus (formulario de la app, vía /api/waitlist).
-- Sin políticas: solo el servidor (clave secreta) lee y escribe. El correo se guarda en minúsculas.
create table if not exists public.waitlist (
  email text primary key check (char_length(email) between 3 and 120),
  name text not null default '' check (char_length(name) <= 80),
  country text not null check (char_length(country) between 1 and 80),
  role text not null default 'Oyente',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.waitlist enable row level security;

-- ============ Membresía de artistas ============
-- Perfil que cada artista publica (uno por cuenta). Solo el servidor lee y escribe (sin políticas):
-- la API valida el contenido (src/lib/artists.js). El artista edita `draft`; al aprobarlo, quien
-- revisa lo copia a `data`, que es lo único que se publica. Así un cambio no sale sin revisión.
-- status: estado de la última revisión de draft: draft (sin enviar), pending (en revisión),
-- approved, rejected (con review_note) o suspended (no se publica nada).
-- Se publica `data` si approved_at no es nulo y status no es suspended.
-- lat y lng son de la CIUDAD (los pone quien revisa, redondeados), nunca de una dirección.
create table if not exists public.artist_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  slug text unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  draft jsonb not null default '{}'::jsonb,
  data jsonb,
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected', 'suspended')),
  review_note text not null default '' check (char_length(review_note) <= 400),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists artist_profiles_status_idx on public.artist_profiles (status);
alter table public.artist_profiles enable row level security;

-- Suscripción de artista en Polar (producto aparte de Plus). La escribe solo el webhook.
create table if not exists public.artist_subs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  status text not null default 'none',
  active boolean not null default false,        -- true = membresía de artista al día
  polar_customer_id text,
  polar_subscription_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  polar_modified_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.artist_subs enable row level security;

-- Igual que upsert_member: descarta avisos de Polar que llegan fuera de orden.
create or replace function public.upsert_artist_sub(m jsonb) returns boolean
language sql security invoker set search_path = '' as $$
  with up as (
    insert into public.artist_subs as t (user_id, email, status, active, polar_customer_id, polar_subscription_id,
                                         current_period_end, cancel_at_period_end, polar_modified_at, updated_at)
    values ((m->>'user_id')::uuid, m->>'email', coalesce(m->>'status', 'unknown'), coalesce((m->>'plus')::boolean, false),
            m->>'polar_customer_id', m->>'polar_subscription_id', (m->>'current_period_end')::timestamptz,
            coalesce((m->>'cancel_at_period_end')::boolean, false), (m->>'polar_modified_at')::timestamptz, now())
    on conflict (user_id) do update set
      email = coalesce(excluded.email, t.email),
      status = excluded.status,
      active = excluded.active,
      polar_customer_id = coalesce(excluded.polar_customer_id, t.polar_customer_id),
      polar_subscription_id = excluded.polar_subscription_id,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      polar_modified_at = excluded.polar_modified_at,
      updated_at = now()
    where (t.polar_modified_at is null or excluded.polar_modified_at >= t.polar_modified_at)
      and not (t.active and not excluded.active and t.polar_subscription_id is distinct from excluded.polar_subscription_id)
    returning 1
  )
  select exists (select 1 from up);
$$;
revoke execute on function public.upsert_artist_sub(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_artist_sub(jsonb) to service_role;
