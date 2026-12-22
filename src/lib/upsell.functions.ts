/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Ofertas DESPUÉS DE PAGAR (página "Gracias por tu compra").
//
//   Pantalla 1: una funda parecida a la comprada con −15 % durante 5 minutos.
//   Pantalla 2: 4 fundas (2 parecidas + más vendidas) con −20 % durante 3 min.
//               SOLO si ha comprado la de la pantalla 1.
//
// Seguridad y honestidad:
//   - El session_id del pedido (token largo, solo lo tiene el comprador) hace
//     de llave, igual que en la página de éxito.
//   - La hora de caducidad se guarda en la base de datos al abrir la oferta:
//     recargar la página NO reinicia la cuenta atrás, y pasado el tiempo el
//     servidor ya no acepta la oferta.
//   - Precio, stock y descuento se calculan SIEMPRE aquí, nunca en el navegador.
//   - Cobro con un clic: con la tarjeta (o Apple/Google Pay) que Stripe guardó
//     en el primer pago. Si no hay tarjeta guardada (PayPal, Bizum…) o el banco
//     pide confirmar, se abre un pago rápido de Stripe solo por esa funda.
//   - Pedido en efectivo (recogida): no se cobra; se añade y se paga al recoger.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PHONE_MODELS } from "@/lib/phone-models";
import { MAGSAFE_EXTRA_CENTS, applyPercentDiscount } from "@/lib/pricing";

export type UpsellOfferProduct = {
  id: string;
  handle: string;
  title: string;
  image: string | null;
  /** Precio normal (sin MagSafe). */
  priceCents: number;
  /** Ya añadida al pedido en esta oferta. */
  added: boolean;
};

export type UpsellOffer =
  | { ok: false; reason: "none" | "done" | "expired" }
  | {
      ok: true;
      offerId: string;
      step: 1 | 2;
      percent: number;
      expiresAt: string;
      serverNow: string;
      firstName: string | null;
      model: string | null;
      magsafe: boolean;
      magsafeExtraCents: number;
      /** Modelos con stock, para normal y para MagSafe. */
      models: { normal: string[]; magsafe: string[] };
      isCash: boolean;
      products: UpsellOfferProduct[];
    };

const SessionSchema = z.string().min(8).max(255);

export const getUpsellOffer = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ sessionId: SessionSchema, step: z.union([z.literal(1), z.literal(2)]) }).parse(d))
  .handler(async ({ data }): Promise<UpsellOffer> => {
    const S = await import("@/lib/upsell.server");
    const order = await S.loadOrderBySession(data.sessionId);
    if (!order || !S.orderEligible(order)) return { ok: false, reason: "none" };
    const db = await S.admin();

    const { data: offers } = await db
      .from("upsell_offers")
      .select("id, step, percent, product_ids, expires_at, closed_at")
      .eq("order_id", order.id);
    const list = (offers ?? []) as Array<{ id: string; step: number; percent: number; product_ids: string[]; expires_at: string; closed_at: string | null }>;
    let offer = list.find((o) => o.step === data.step);

    if (!offer) {
      // La pantalla 2 (−20 %) solo la ve quien COMPRÓ la oferta de la pantalla 1.
      // Si la rechaza o se le acaba el tiempo, no sale nada más (así nadie
      // aprende a rechazar para esperar un descuento mayor).
      if (data.step === 2) {
        const first = list.find((o) => o.step === 1);
        if (!first) return { ok: false, reason: "none" };
        const { data: bought } = await db.from("upsell_charges").select("ref").eq("offer_id", first.id).limit(1);
        if (!bought || !bought.length) return { ok: false, reason: "none" };
      }
      const exclude = list.flatMap((o) => o.product_ids ?? []);
      const ids = await S.chooseProducts(order, data.step, exclude);
      if (!ids.length) return { ok: false, reason: "none" };
      const minutes = data.step === 1 ? S.UPSELL_STEP1_MINUTES : S.UPSELL_STEP2_MINUTES;
      const { data: created } = await db
        .from("upsell_offers")
        .upsert(
          {
            order_id: order.id,
            step: data.step,
            percent: data.step === 1 ? S.UPSELL_STEP1_PERCENT : S.UPSELL_STEP2_PERCENT,
            product_ids: ids,
            expires_at: new Date(Date.now() + minutes * 60_000).toISOString(),
          },
          { onConflict: "order_id,step", ignoreDuplicates: true },
        )
        .select("id, step, percent, product_ids, expires_at, closed_at")
        .maybeSingle();
      offer = created ?? undefined;
      if (!offer) {
        // Otra pestaña la creó a la vez: se lee la que quedó.
        const { data: again } = await db
          .from("upsell_offers")
          .select("id, step, percent, product_ids, expires_at, closed_at")
          .eq("order_id", order.id)
          .eq("step", data.step)
          .maybeSingle();
        offer = again ?? undefined;
      }
      if (!offer) return { ok: false, reason: "none" };
    }

    if (offer.closed_at) return { ok: false, reason: "done" };
    if (new Date(offer.expires_at).getTime() <= Date.now()) return { ok: false, reason: "expired" };

    const [products, charged, normal, magsafe] = await Promise.all([
      S.productsByIds(offer.product_ids ?? []),
      db.from("upsell_charges").select("product_id").eq("offer_id", offer.id),
      S.modelsWithStock(false),
      S.modelsWithStock(true),
    ]);
    const addedIds = new Set(((charged.data ?? []) as Array<{ product_id: string }>).map((r) => r.product_id));
    if (!products.length) return { ok: false, reason: "none" };
    const phone = S.orderPhone(order);

    return {
      ok: true,
      offerId: offer.id,
      step: offer.step as 1 | 2,
      percent: offer.percent,
      expiresAt: offer.expires_at,
      serverNow: new Date().toISOString(),
      firstName: (order.customer_name ?? "").trim().split(/\s+/)[0] || null,
      model: phone.model,
      magsafe: phone.magsafe,
      magsafeExtraCents: MAGSAFE_EXTRA_CENTS,
      models: { normal, magsafe },
      isCash: S.isCashOrder(order),
      products: products.map((p) => ({
        id: p.id,
        handle: p.handle,
        title: p.title,
        image: p.image,
        priceCents: p.priceCents,
        added: addedIds.has(p.id),
      })),
    };
  });

/** "Rechazar esta oferta" o se acabó el tiempo: se cierra para siempre. */
export const closeUpsellOffer = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ sessionId: SessionSchema, offerId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const S = await import("@/lib/upsell.server");
    const order = await S.loadOrderBySession(data.sessionId);
    if (!order) return { ok: false };
    const db = await S.admin();
    await db
      .from("upsell_offers")
      .update({ closed_at: new Date().toISOString() })
      .eq("id", data.offerId)
      .eq("order_id", order.id)
      .is("closed_at", null);
    return { ok: true };
  });

export type AcceptUpsellResult =
  | { ok: true; added: true }
  | { ok: true; redirect: string }
  | { ok: false; error: string };

export const acceptUpsell = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        sessionId: SessionSchema,
        offerId: z.string().uuid(),
        productId: z.string().uuid(),
        model: z.string().min(3).max(60),
        magsafe: z.boolean(),
        origin: z.string().url().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<AcceptUpsellResult> => {
    const S = await import("@/lib/upsell.server");
    const order = await S.loadOrderBySession(data.sessionId);
    if (!order || !S.orderEligible(order)) return { ok: false, error: "Esta oferta ya no está disponible." };
    const db = await S.admin();

    const { data: offer } = await db
      .from("upsell_offers")
      .select("id, step, percent, product_ids, expires_at, closed_at")
      .eq("id", data.offerId)
      .eq("order_id", order.id)
      .maybeSingle();
    // 15 s de margen por si el clic llega justo al final de la cuenta atrás.
    if (!offer || offer.closed_at || new Date(offer.expires_at).getTime() + 15_000 < Date.now()) {
      return { ok: false, error: "Esta oferta ha caducado." };
    }
    if (!(offer.product_ids ?? []).includes(data.productId)) return { ok: false, error: "Esta oferta ya no está disponible." };
    const { data: dup } = await db
      .from("upsell_charges")
      .select("ref")
      .eq("offer_id", offer.id)
      .eq("product_id", data.productId)
      .limit(1);
    if (dup && dup.length) return { ok: false, error: "Esta funda ya está añadida a tu pedido." };

    if (!PHONE_MODELS.iPhone.includes(data.model)) return { ok: false, error: "Elige un modelo de iPhone." };
    if ((await S.caseModelStock(data.model, data.magsafe)) <= 0) {
      return { ok: false, error: `Ahora mismo no nos quedan fundas${data.magsafe ? " MagSafe" : ""} para ${data.model}.` };
    }
    const [product] = await S.productsByIds([data.productId]);
    if (!product) return { ok: false, error: "Esta funda se ha agotado." };

    const percent = Number(offer.percent);
    const unit = applyPercentDiscount(product.priceCents + (data.magsafe ? MAGSAFE_EXTRA_CENTS : 0), percent);
    const attributes = [
      { key: "Marca", value: "iPhone" },
      { key: "Modelo", value: data.model },
      ...(data.magsafe ? [{ key: "Tipo", value: "MagSafe" }] : []),
      { key: "Oferta", value: "Añadida después de pagar" },
    ];
    const item = {
      variant_id: product.variantId,
      product_handle: product.handle,
      title: `${product.title} · Oferta −${percent} %`,
      unit_price_cents: unit,
      quantity: 1,
      attributes,
    };
    const closeIfStep1 = async () => {
      if (offer.step === 1) await db.from("upsell_offers").update({ closed_at: new Date().toISOString() }).eq("id", offer.id);
    };
    const sameParcel = "va en el MISMO paquete que el pedido";

    // ---- Pedido en efectivo: se añade y se paga al recoger ----
    if (S.isCashOrder(order)) {
      const r = await S.applyUpsell({
        ref: `cash-up_${offer.id}_${product.id}`,
        order,
        offerId: offer.id,
        productId: product.id,
        item,
        paymentNote: `OFERTA AÑADIDA a un pedido de recogida — PENDIENTE de cobro en tienda (${(unit / 100).toFixed(2)} €)`,
      });
      if (!r.ok) return { ok: false, error: "No se pudo añadir. Inténtalo de nuevo." };
      await closeIfStep1();
      return { ok: true, added: true };
    }

    // ---- Cobro con un clic con la tarjeta guardada ----
    let customer: string | null = null;
    if (order.stripe_payment_intent) {
      const pi = await S.stripeApi("GET", `/v1/payment_intents/${encodeURIComponent(order.stripe_payment_intent)}`);
      customer = typeof pi.body?.customer === "string" ? pi.body.customer : null;
      const pm = typeof pi.body?.payment_method === "string" ? pi.body.payment_method : null;
      if (pi.ok && customer && pm) {
        const charge = await S.stripeApi(
          "POST",
          "/v1/payment_intents",
          [
            ["amount", String(unit)],
            ["currency", "eur"],
            ["customer", customer],
            ["payment_method", pm],
            ["off_session", "true"],
            ["confirm", "true"],
            ["description", `Kasea · ${item.title} (añadida al pedido)`],
            ...(order.email ? ([["receipt_email", order.email]] as Array<[string, string]>) : []),
            ["metadata[upsell_order_id]", order.id],
            ["metadata[upsell_offer_id]", offer.id],
            ["metadata[upsell_product_id]", product.id],
          ],
          `upsell_${offer.id}_${product.id}`,
        );
        if (charge.ok && charge.body?.status === "succeeded") {
          const r = await S.applyUpsell({
            ref: String(charge.body.id),
            order,
            offerId: offer.id,
            productId: product.id,
            item,
            paymentNote: `OFERTA AÑADIDA DESPUÉS DE PAGAR — cobrada con tarjeta (${(unit / 100).toFixed(2)} €), ${sameParcel}`,
          });
          if (!r.ok) {
            console.error("[upsell] cobrado pero no añadido al pedido:", charge.body.id);
            return { ok: false, error: "Se ha cobrado pero no se pudo añadir. Escríbenos por WhatsApp y lo arreglamos." };
          }
          await closeIfStep1();
          return { ok: true, added: true };
        }
        // Si el banco pide confirmar (3D Secure) o rechaza, se pasa al pago rápido.
      }
    }

    // ---- Pago rápido de Stripe solo por esta funda ----
    const base = (process.env.SITE_URL || data.origin || "").replace(/\/$/, "");
    if (!base) return { ok: false, error: "No se pudo abrir el pago." };
    const back = `${base}/checkout/exito?session_id=${encodeURIComponent(order.stripe_session_id)}`;
    const params: Array<[string, string]> = [
      ["mode", "payment"],
      ["locale", "es"],
      ["line_items[0][quantity]", "1"],
      ["line_items[0][price_data][currency]", "eur"],
      ["line_items[0][price_data][unit_amount]", String(unit)],
      ["line_items[0][price_data][product_data][name]", item.title],
      ["line_items[0][price_data][product_data][description]", `Modelo: ${data.model}${data.magsafe ? " · MagSafe" : ""} · Va en el mismo paquete que tu pedido`],
      ...(product.image ? ([["line_items[0][price_data][product_data][images][0]", product.image]] as Array<[string, string]>) : []),
      ["line_items[0][price_data][product_data][metadata][variant_id]", product.variantId],
      ["line_items[0][price_data][product_data][metadata][attrs]", JSON.stringify(attributes)],
      ["metadata[upsell_order_id]", order.id],
      ["metadata[upsell_offer_id]", offer.id],
      ["metadata[upsell_product_id]", product.id],
      ["metadata[upsell_handle]", product.handle],
      ["expires_at", String(Math.floor(Date.now() / 1000) + 31 * 60)],
      ["success_url", `${back}&oferta=ok`],
      ["cancel_url", back],
    ];
    if (customer) params.push(["customer", customer]);
    else if (order.email) params.push(["customer_email", order.email]);
    const session = await S.stripeApi("POST", "/v1/checkout/sessions", params);
    if (!session.ok || !session.body?.url) {
      return { ok: false, error: session.body?.error?.message ? `No se pudo abrir el pago: ${session.body.error.message}` : "No se pudo abrir el pago." };
    }
    await closeIfStep1();
    return { ok: true, redirect: String(session.body.url) };
  });
