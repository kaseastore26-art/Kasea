-- ============================================================================
-- Opiniones de clientes (reseñas).
--
--   reviews        cada opinión: estrellas, comentario, foto opcional.
--                  TODAS entran como 'pending' y solo se ven en la web cuando
--                  el admin las publica desde el panel (Admin → Opiniones).
--                  verified = true si llega desde el enlace del correo de un
--                  pedido real ("Compra verificada").
--   orders         + shipped_at (cuándo pasó a enviado/entregado) y
--                  review_requested_at (cuándo se le pidió la opinión).
--
-- Seguridad: todo se lee/escribe desde el servidor con la service_role. Nadie
-- desde el navegador puede leer correos ni opiniones sin publicar.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reviews (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  order_id        uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  product_handle  text,
  product_title   text,
  author_name     text NOT NULL,
  email           text,
  rating          smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body            text NOT NULL DEFAULT '',
  photo_url       text,
  verified        boolean NOT NULL DEFAULT false,
  source          text NOT NULL DEFAULT 'web' CHECK (source IN ('email', 'web')),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected')),
  published_at    timestamptz,
  reply           text,
  replied_at      timestamptz
);

CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_handle ON public.reviews(product_handle);
-- Una sola opinión por funda y pedido.
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_order_product
  ON public.reviews(order_id, product_handle) WHERE order_id IS NOT NULL;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.reviews TO service_role;

-- ---------------------------------------------------------------------------
-- Pedidos: fecha de envío y de petición de opinión
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipped_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS review_requested_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_order_shipped_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.shipped_at IS NULL
     AND NEW.status IN ('fulfilled', 'delivered')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    NEW.shipped_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_shipped_at ON public.orders;
CREATE TRIGGER trg_orders_shipped_at
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_shipped_at();

-- ---------------------------------------------------------------------------
-- Almacenamiento: fotos de las opiniones y vídeo de la ficha de producto
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('review-photos', 'review-photos', true, 5242880, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('site-videos', 'site-videos', true, 52428800, ARRAY['video/mp4', 'video/quicktime', 'video/webm'])
ON CONFLICT (id) DO NOTHING;

-- Las fotos de opiniones solo las sube el servidor (service_role). El vídeo lo
-- sube el admin desde el panel.
DROP POLICY IF EXISTS "Admins can upload site-videos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update site-videos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete site-videos" ON storage.objects;
CREATE POLICY "Admins can upload site-videos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'site-videos' AND private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update site-videos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'site-videos' AND private.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete site-videos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'site-videos' AND private.has_role(auth.uid(), 'admin'));
