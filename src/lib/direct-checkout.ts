/* eslint-disable @typescript-eslint/no-explicit-any */
// Del carrito directamente a la pantalla de pago de Stripe (envío a domicilio).
// Stripe pide ahí correo, nombre, dirección y teléfono, junto con el pago.
// Recoger en tienda sigue en /checkout. Si hay un código (p. ej. el de la
// ruleta) se manda; si ya no vale, se paga sin él en vez de bloquear la compra.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { createCheckoutSession } from "@/lib/checkout.functions";
import { useCartStore } from "@/lib/cart";
import { trackSite } from "@/lib/site-tracking";
import { confirmPayNotice } from "@/components/PayNotice";

export function useDirectCheckout() {
  const start = useServerFn(createCheckoutSession);
  const [loading, setLoading] = useState(false);

  const go = async (discountCode?: string | null) => {
    const items = useCartStore.getState().items;
    if (!items.length || loading) return;
    setLoading(true);
    // Aviso de Admin → Textos (p. ej. Reyes): sale justo al ir al pago, unos segundos,
    // mientras se prepara la pantalla de pago por detrás (así no se espera más).
    const notice = confirmPayNotice();
    trackSite("begin_checkout");

    // Píxel de Meta: "Pago iniciado".
    try {
      const fbq = (window as any).fbq;
      if (typeof fbq === "function") {
        const value = items.reduce((n, i) => n + parseFloat(i.price.amount) * i.quantity, 0);
        fbq("track", "InitiateCheckout", {
          content_ids: items.map((i) => i.variantId),
          content_type: "product",
          contents: items.map((i) => ({ id: i.variantId, quantity: i.quantity })),
          num_items: items.reduce((n, i) => n + i.quantity, 0),
          value: Math.round(value * 100) / 100,
          currency: items[0]?.price.currencyCode ?? "EUR",
        });
      }
    } catch {
      /* nunca bloquea el pago */
    }

    try {
      const send = (code?: string | null) =>
        start({
          data: {
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            attributes: i.attributes,
            customDesignId: i.customDesignId,
          })),
          deliveryMethod: "delivery",
          origin: window.location.origin,
          ...(code ? { discountCode: code } : {}),
          },
        });
      let res = await send(discountCode);
      if ("error" in res && discountCode && /código/i.test(res.error ?? "")) {
        toast.message("Tu código de descuento ya no es válido. Puedes pagar sin él.");
        res = await send(null);
      }
      if ("url" in res) {
        await notice;
        window.location.href = res.url;
        return; // se queda "cargando" mientras abre Stripe
      }
      await notice;
      toast.error(res.error ?? "No se pudo iniciar el pago.");
    } catch (error) {
      console.error(error);
      toast.error("No se pudo iniciar el pago", { description: "Inténtalo de nuevo." });
    }
    setLoading(false);
  };

  return { go, loading };
}
