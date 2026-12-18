-- Estadísticas propias de la web (Admin → Estadísticas).
-- Guarda solo pasos anónimos: "alguien vio la tienda / una funda / añadió al
-- carrito / fue a pagar". Sin nombres, correos ni IPs.
create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id text not null,
  event text not null check (event in ('page_view', 'view_product', 'add_to_cart', 'begin_checkout')),
  path text,
  product_handle text
);

create index if not exists site_events_created_at_idx on public.site_events (created_at);

-- Solo el servidor (service role) puede leer y escribir.
alter table public.site_events enable row level security;

-- Resumen del embudo entre dos fechas: personas (sesiones) y veces por paso.
create or replace function public.site_funnel(p_from timestamptz, p_to timestamptz)
returns table (event text, sessions bigint, events bigint)
language sql
stable
security definer
set search_path = public
as $$
  select e.event, count(distinct e.session_id), count(*)
  from public.site_events e
  where e.created_at >= p_from and e.created_at < p_to
  group by e.event;
$$;

-- Visitas (personas distintas) por día, en hora de Madrid.
create or replace function public.site_daily_sessions(p_from timestamptz, p_to timestamptz)
returns table (day date, sessions bigint)
language sql
stable
security definer
set search_path = public
as $$
  select (e.created_at at time zone 'Europe/Madrid')::date as day, count(distinct e.session_id)
  from public.site_events e
  where e.created_at >= p_from and e.created_at < p_to and e.event = 'page_view'
  group by 1
  order by 1;
$$;

revoke all on function public.site_funnel(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.site_daily_sessions(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.site_funnel(timestamptz, timestamptz) to service_role;
grant execute on function public.site_daily_sessions(timestamptz, timestamptz) to service_role;

-- Permisos explícitos para el servidor (el proyecto no los da solos).
GRANT SELECT, INSERT, DELETE ON TABLE public.site_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.site_events_id_seq TO service_role;
