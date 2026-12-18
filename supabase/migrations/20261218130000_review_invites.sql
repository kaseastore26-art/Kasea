-- ============================================================================
-- Opiniones de clientes de la TIENDA FÍSICA.
--
--   review_invites  enlace/QR de un solo uso que el admin crea para una
--                   clienta que ha comprado en la tienda. Su opinión sale con
--                   "Compra en tienda" (source = 'store').
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.review_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  note        text,
  used_at     timestamptz,
  review_id   uuid REFERENCES public.reviews(id) ON DELETE SET NULL
);

ALTER TABLE public.review_invites ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.review_invites TO service_role;

-- Nuevo origen de opinión: 'store' (tienda física).
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_source_check;
ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_source_check CHECK (source IN ('email', 'web', 'store'));
