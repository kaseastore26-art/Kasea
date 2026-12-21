-- ============================================================================
-- Ofertas DESPUÉS DE PAGAR (post-compra)
--
--   upsell_offers   una oferta por pedido y pantalla (1: una funda −15 %,
--                   2: varias fundas −20 %), con su hora real de caducidad.
--   upsell_charges  cada funda añadida (cobro de Stripe, pago rápido o pedido
--                   en efectivo). La clave `ref` evita cobrar/añadir dos veces.
--   apply_upsell()  añade la funda al MISMO pedido: línea nueva, descuenta
--                   stock y suma el importe al total. Atómica e idempotente.
-- Solo el servidor (service_role) toca estas tablas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.upsell_offers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  step        integer NOT NULL CHECK (step IN (1, 2)),
  percent     integer NOT NULL CHECK (percent BETWEEN 1 AND 90),
  product_ids uuid[] NOT NULL DEFAULT '{}',
  expires_at  timestamptz NOT NULL,
  closed_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, step)
);

CREATE TABLE IF NOT EXISTS public.upsell_charges (
  ref          text PRIMARY KEY,
  order_id     uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  offer_id     uuid REFERENCES public.upsell_offers(id) ON DELETE SET NULL,
  product_id   uuid,
  amount_cents integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_upsell_charges_offer ON public.upsell_charges(offer_id);

ALTER TABLE public.upsell_offers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upsell_charges ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.upsell_offers  TO service_role;
GRANT ALL ON public.upsell_charges TO service_role;
GRANT SELECT ON public.upsell_offers  TO authenticated;
GRANT SELECT ON public.upsell_charges TO authenticated;

CREATE OR REPLACE FUNCTION public.apply_upsell(
  _ref        text,
  _order_id   uuid,
  _offer_id   uuid,
  _product_id uuid,
  _item       jsonb,
  _amount     integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _qty     integer := COALESCE((_item->>'quantity')::int, 1);
  _updated integer;
BEGIN
  -- Ya añadida (reintento de Stripe o doble clic): no se repite.
  IF EXISTS (SELECT 1 FROM public.upsell_charges WHERE ref = _ref) THEN
    RETURN jsonb_build_object('already_processed', true);
  END IF;

  INSERT INTO public.upsell_charges (ref, order_id, offer_id, product_id, amount_cents)
  VALUES (_ref, _order_id, _offer_id, _product_id, COALESCE(_amount, 0));

  UPDATE public.product_variants
    SET stock = stock - _qty
    WHERE id = NULLIF(_item->>'variant_id', '')::uuid
      AND stock >= _qty;
  GET DIAGNOSTICS _updated = ROW_COUNT;
  IF _updated = 0 THEN
    UPDATE public.orders SET needs_review = true WHERE id = _order_id;
  END IF;

  INSERT INTO public.order_items (
    order_id, variant_id, product_handle, title, unit_price_cents, quantity, attributes
  ) VALUES (
    _order_id,
    NULLIF(_item->>'variant_id', '')::uuid,
    _item->>'product_handle',
    COALESCE(_item->>'title', 'Producto'),
    COALESCE((_item->>'unit_price_cents')::int, 0),
    _qty,
    COALESCE(_item->'attributes', '[]'::jsonb)
  );

  UPDATE public.orders
    SET subtotal_cents = subtotal_cents + COALESCE(_amount, 0),
        total_cents    = total_cents + COALESCE(_amount, 0),
        updated_at     = now()
    WHERE id = _order_id;

  RETURN jsonb_build_object('already_processed', false);
END
$$;

REVOKE ALL ON FUNCTION public.apply_upsell(text, uuid, uuid, uuid, jsonb, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_upsell(text, uuid, uuid, uuid, jsonb, integer)
  TO service_role;
