-- ============================================================================
-- Suscriptores de novedades (email marketing).
--
-- Se apuntan desde la ruleta de la web aceptando recibir novedades y ofertas.
-- A cada uno le toca un premio. Si es un descuento, se le crea un código propio
-- de un solo uso que caduca a los 20 minutos (tabla discount_codes, nota
-- "Ruleta"). Si es un regalo, el código se guarda aquí y se gestiona a mano.
-- Solo el servidor (service_role) lee y escribe: nadie puede listar correos.
-- ============================================================================
create table if not exists public.newsletter_subscribers (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (email = lower(email)),
  created_at       timestamptz not null default now(),
  consent_at       timestamptz not null default now(),
  source           text not null default 'popup',
  discount_code    text,
  prize            text,          -- premio de la ruleta (ej. "5 %", "Cuerda de regalo")
  unsubscribed_at  timestamptz
);

alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from anon, authenticated;
grant all on public.newsletter_subscribers to service_role;
