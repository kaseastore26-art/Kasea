-- ============================================================================
-- Correos automáticos (secuencias): BIENVENIDA (7 correos) y CARRITO (3).
--
--   email_flow_settings  cada secuencia encendida o apagada (empiezan APAGADAS
--                        para poder probarlas primero con "Enviarme una prueba").
--   cart_abandons        carritos abandonados de gente que nos ha dado su correo
--                        (ruleta o pantalla de pago de Stripe).
--   email_flow_sends     cada correo enviado (o saltado). Evita repetir.
-- Solo el servidor (service_role) toca estas tablas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_flow_settings (
  flow       text PRIMARY KEY CHECK (flow IN ('welcome', 'cart')),
  enabled    boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.email_flow_settings (flow, enabled) VALUES ('welcome', false), ('cart', false)
ON CONFLICT (flow) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.cart_abandons (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  customer_name text,
  source        text NOT NULL CHECK (source IN ('visitor', 'stripe')),
  ref           text NOT NULL UNIQUE,
  started_at    timestamptz NOT NULL,
  items         jsonb NOT NULL DEFAULT '[]'::jsonb,
  recover_url   text,
  step_sent     integer NOT NULL DEFAULT 0,
  closed_at     timestamptz,
  close_reason  text,
  discount_code text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cart_abandons_open ON public.cart_abandons (email) WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.email_flow_sends (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  flow       text NOT NULL,
  step       integer NOT NULL,
  email      text NOT NULL,
  ref        text NOT NULL,
  status     text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'skipped', 'error')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (flow, ref, step)
);
CREATE INDEX IF NOT EXISTS idx_email_flow_sends_email ON public.email_flow_sends (email, created_at);

ALTER TABLE public.email_flow_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_abandons       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_flow_sends    ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.email_flow_settings TO service_role;
GRANT ALL ON public.cart_abandons       TO service_role;
GRANT ALL ON public.email_flow_sends    TO service_role;
