/* eslint-disable @typescript-eslint/no-explicit-any */
// Del carrito directamente a la pantalla de pago de Stripe (envío a domicilio).
// Stripe pide ahí correo, nombre, dirección y teléfono, junto con el pago.
// Recoger en tienda y los códigos de descuento siguen en /checkout.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { createCheckoutSession } from "@/lib/checkout.functions";
import { useCartStore } from "@/lib/cart";
import { trackSite } from "@/lib/site-tracking";

export function useDirectCheckout() {
  const start = useServerFn(createCheckoutSession);
  const [loading, setLoading] = useState(false);

  const go = async () => {
    const items = useCartStore.getState().items;
    if (!items.length || loading) return;
    setLoading(true);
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
      const res = await start({
        data: {
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            attributes: i.attributes,
            customDesignId: i.customDesignId,
          })),
          deliveryMethod: "delivery",
          origin: window.location.origin,
        },
      });
      if ("url" in res) {
        window.location.href = res.url;
        return; // se queda "cargando" mientras abre Stripe
      }
      toast.error(res.error ?? "No se pudo iniciar el pago.");
    } catch (error) {
      console.error(error);
      toast.error("No se pudo iniciar el pago", { description: "Inténtalo de nuevo." });
    }
    setLoading(false);
  };

  return { go, loading };
}
