-- ============================================================================
-- Correos de DESPUÉS DE COMPRAR (6): se añaden a los correos automáticos.
-- Empiezan APAGADOS. Solo entran los pedidos hechos DESPUÉS de encenderlos
-- (enabled_since), para no escribir de golpe a clientes antiguos.
-- ============================================================================
ALTER TABLE public.email_flow_settings DROP CONSTRAINT IF EXISTS email_flow_settings_flow_check;
ALTER TABLE public.email_flow_settings ADD CONSTRAINT email_flow_settings_flow_check CHECK (flow IN ('welcome', 'cart', 'post'));
ALTER TABLE public.email_flow_settings ADD COLUMN IF NOT EXISTS enabled_since timestamptz;
INSERT INTO public.email_flow_settings (flow, enabled) VALUES ('post', false) ON CONFLICT (flow) DO NOTHING;
