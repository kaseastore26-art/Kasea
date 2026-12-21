-- ============================================================================
-- Segmentos de suscriptores.
-- Cuando alguien juega a la ruleta (y acepta), su navegador recibe un id
-- (visitor_id) y lo que hace en la web a partir de ahí (fundas que mira, añadir
-- al carrito, ir a pagar) queda unido a su correo. Antes de jugar, todo sigue
-- siendo anónimo. Solo el servidor lee estas tablas.
-- ============================================================================
alter table public.site_events add column if not exists visitor_id text;
create index if not exists site_events_visitor_idx on public.site_events (visitor_id) where visitor_id is not null;
alter table public.newsletter_subscribers add column if not exists visitor_id text;
