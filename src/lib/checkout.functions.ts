// ============================================================================
// Checkout con Stripe (Checkout hosted) — creación de la sesión de pago.
//
// Seguridad (crítico, es producción con dinero):
//   - El precio y el stock NUNCA se confían al cliente: se releen de Supabase.
//   - Un producto inactivo o sin stock suficiente bloquea la compra.
//   - El código de descuento se vuelve a comprobar aquí (no vale lo que diga
//     el navegador) y el envío se recalcula con los precios del admin.
//   - La secret key de Stripe vive solo en el servidor (process.env).
//   - Sin SDK: se usa la API REST de Stripe vía fetch (cero dependencias).
//
// Cada línea lleva `variant_id` en product_data.metadata para que el webhook
// (Fase 4) pueda descontar stock y crear el pedido de forma fiable.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { getRequest } from "@tanstack/react-start/server";

// Datos para que Meta reconozca al comprador (Conversions API): IP, navegador
// y las cookies _fbp/_fbc del píxel. Se guardan en la metadata de Stripe.
async function metaTrackingMetadata(): Promise<Record<string, string>> {
  try {
    const req = getRequest();
    const h = req.headers;
    const cookies = Object.fromEntries(
      (h.get("cookie") ?? "")
        .split(";")
        .map((c) => c.trim().split("="))
        .filter((kv) => kv.length >= 2)
        .map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]),
    ) as Record<string, string>;
    const ip = (h.get("cf-connecting-ip") || h.get("x-forwarded-for") || h.get("x-real-ip") || "")
      .split(",")[0]
      .trim();
    const out: Record<string, string> = {};
    if (ip) out.client_ip = ip.slice(0, 100);
    const ua = h.get("user-agent");
    if (ua) out.client_ua = ua.slice(0, 480);
    if (cookies._fbp) out.fbp = cookies._fbp.slice(0, 200);
    if (cookies._fbc) out.fbc = cookies._fbc.slice(0, 480);
    return out;
  } catch {
    return {};
  }
}
import {
  DEFAULT_SHIPPING_SETTINGS,
  HOME_DELIVERY_LABEL,
  NACEX_POINT_ENABLED,
  MULTI_CASE_DISCOUNT_PERCENT,
  applyPercentDiscount,
  computeShippingCents,
  discountNoteText,
  isCaseProduct,
  isMagSafeAttrs,
  magsafeExtraCents,
  splitMultiCaseDiscount,
  GIFT_MIN_CASES,
  isScreenProtector,
  type ShippingSettings,
} from "@/lib/pricing";

/** Texto de la promoción que aparece en el pago y en el pedido. */
const PROMO_LABEL = `Promoción 2.ª funda (−${MULTI_CASE_DISCOUNT_PERCENT} %)`;
/** Coletilla del protector de pantalla de regalo (3 fundas). */
const GIFT_SUFFIX = ` · Regalo por ${GIFT_MIN_CASES} fundas`;
/** Coletilla del nombre de las fundas con la promoción (se ve en el pedido y los correos). */
const PROMO_SUFFIX = ` · 2.ª funda −${MULTI_CASE_DISCOUNT_PERCENT} %`;

function publicClient() {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

// Tarifas de envío editables en el admin (tabla shop_settings).
async function loadShippingSettings(
  supabase: ReturnType<typeof publicClient>,
): Promise<ShippingSettings> {
  const { data } = await supabase
    .from("shop_settings")
    .select("shipping_flat_cents, shipping_nacex_cents, shipping_free_threshold_cents")
    .eq("id", "default")
    .maybeSingle();
  return {
    flatCents: data?.shipping_flat_cents ?? DEFAULT_SHIPPING_SETTINGS.flatCents,
    nacexCents: data?.shipping_nacex_cents ?? DEFAULT_SHIPPING_SETTINGS.nacexCents,
    freeThresholdCents:
      data?.shipping_free_threshold_cents ?? DEFAULT_SHIPPING_SETTINGS.freeThresholdCents,
  };
}

// Comprueba el código de descuento (si viene). Devuelve null si no hay código.
async function resolveDiscount(
  raw?: string,
): Promise<{ code: string; percent: number } | null | { error: string }> {
  if (!raw || !raw.trim()) return null;
  const { findValidDiscount } = await import("@/lib/discount.server");
  return findValidDiscount(raw);
}

// Aplana un objeto/array a los pares clave-valor con notación de corchetes
// que espera la API de Stripe (application/x-www-form-urlencoded).
function toStripePairs(obj: unknown, prefix = "", pairs: Array<[string, string]> = []) {
  if (obj === null || obj === undefined) return pairs;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => toStripePairs(item, `${prefix}[${i}]`, pairs));
  } else if (typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      toStripePairs(v, prefix ? `${prefix}[${k}]` : k, pairs);
    }
  } else {
    pairs.push([prefix, String(obj)]);
  }
  return pairs;
}

const ItemSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().positive().max(99),
  attributes: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
  customDesignId: z.string().uuid().optional(),
});
const InputSchema = z.object({
  items: z.array(ItemSchema).min(1),

  deliveryMethod: z
    .enum(["delivery", "pickup", "nacex_point"])
    .default("delivery"),

  // Datos del cliente. En envío a domicilio los pide Stripe en su pantalla de
  // pago (con Apple Pay / PayPal se rellenan solos); en recogida, nuestro formulario.
  customerName: z.string().trim().max(120).optional(),
  customerEmail: z.string().trim().max(200).optional(),
  customerPhone: z.string().trim().max(30).optional(),

  // Dirección de envío
  shippingAddress: z.string().trim().max(200).optional(),
  shippingPostalCode: z.string().trim().max(10).optional(),
  shippingCity: z.string().trim().max(100).optional(),
  shippingProvince: z.string().trim().max(100).optional(),
  shippingCountry: z.string().trim().max(100).optional(),

  // NACEX (desactivado de momento, se conserva por si se recupera)
  nacexPostalCode: z.string().trim().max(10).optional(),
  nacexAddress: z.string().trim().max(200).optional(),

  // Código de descuento
  discountCode: z.string().trim().max(60).optional(),

  origin: z.string().url().optional(),
});

type VariantRow = {
  id: string;
  price_cents: number;
  currency: string;
  stock: number;
  title: string;
  products: {
    handle: string;
    title: string;
    status: string;
    tags?: string[] | null;
    is_custom?: boolean | null;
    product_images?: Array<{ url: string; position: number }>;
  } | null;
};

export type CheckoutResult = { url: string } | { error: string };


// Precio base de una línea: el de la variante + el suplemento MagSafe si toca.
function lineBaseCents(
  v: VariantRow,
  item: { attributes?: Array<{ key: string; value: string }>; customDesignId?: string },
): number {
  const custom = !!v.products?.is_custom || !!item.customDesignId;
  const isCase = isCaseProduct(v.products?.tags, { custom });
  return v.price_cents + magsafeExtraCents(item.attributes, { isCase, custom });
}

// Stock físico por modelo de iPhone y por tipo (normal / MagSafe), compartido
// por todas las fundas (también las personalizadas). Devuelve un error si algún
// modelo del carrito no llega.
async function checkCaseModelStock(
  supabase: ReturnType<typeof publicClient>,
  lines: Array<{ item: { quantity: number; attributes?: Array<{ key: string; value: string }> }; isCase: boolean }>,
): Promise<string | null> {
  const need = new Map<string, { model: string; magsafe: boolean; qty: number }>();
  for (const l of lines) {
    if (!l.isCase) continue;
    const model = (l.item.attributes ?? []).find((a) => a.key === "Modelo")?.value?.trim();
    if (!model) continue;
    const magsafe = isMagSafeAttrs(l.item.attributes);
    const key = `${model}|${magsafe ? "m" : "n"}`;
    const cur = need.get(key) ?? { model, magsafe, qty: 0 };
    cur.qty += l.item.quantity;
    need.set(key, cur);
  }
  if (!need.size) return null;
  const models = [...new Set([...need.values()].map((n) => n.model))];
  let rows: Array<{ model: string; stock: number | null; stock_magsafe?: number | null }> | null = null;
  {
    const r = await (supabase as any).from("case_model_stock").select("model, stock, stock_magsafe").in("model", models);
    if (!r.error) rows = r.data;
    else {
      // Por si aún no existe la columna stock_magsafe: MagSafe = sin stock.
      const r2 = await supabase.from("case_model_stock").select("model, stock").in("model", models);
      if (r2.error) return "No se pudo comprobar el stock. Inténtalo de nuevo.";
      rows = r2.data as any;
    }
  }
  const byModel = new Map((rows ?? []).map((r) => [r.model, r]));
  for (const n of need.values()) {
    const row = byModel.get(n.model);
    const left = Number((n.magsafe ? row?.stock_magsafe : row?.stock) ?? 0);
    const what = n.magsafe ? "fundas MagSafe" : "fundas";
    if (left <= 0) return `Ahora mismo no tenemos ${what} para ${n.model}. Estamos reponiendo: vuelve a intentarlo en unos días.`;
    if (n.qty > left) return `Solo nos quedan ${left} ${what} para ${n.model}. Quita alguna de tu bolsa para continuar.`;
  }
  return null;
}

export const createCheckoutSession = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<CheckoutResult> => {
    if (data.deliveryMethod === "nacex_point" && !NACEX_POINT_ENABLED) {
      return { error: "La recogida en punto ya no está disponible. Elige otra forma de entrega." };
    }

    // Envío a domicilio: Stripe recoge correo, nombre, teléfono y dirección.
    const stripeCollects = data.deliveryMethod === "delivery";
    if (!stripeCollects) {
      // Recogida: los datos vienen de nuestro formulario y son obligatorios.
      if (
        (data.customerName ?? "").trim().length < 2 ||
        !z.string().email().safeParse((data.customerEmail ?? "").trim()).success ||
        (data.customerPhone ?? "").trim().length < 6
      ) {
        return { error: "Completa tu nombre, email y teléfono." };
      }
    }

    if (data.deliveryMethod === "nacex_point") {
      if (
        !data.nacexPostalCode?.trim() ||
        !data.nacexAddress?.trim()
      ) {
        return {
          error: "Completa los datos del punto de recogida.",
        };
      }
    }
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) {
      return { error: "El pago aún no está configurado (falta STRIPE_SECRET_KEY)." };
    }

    // Base de las URLs de retorno: preferimos SITE_URL del servidor; si no,
    // el origin del cliente (solo redirige a nuestra propia web).
    const base = (process.env.SITE_URL || data.origin || "").replace(/\/$/, "");
    if (!base) return { error: "No se pudo determinar la URL del sitio." };

    // Código de descuento (se revalida aquí, en el servidor).
    const discount = await resolveDiscount(data.discountCode);
    if (discount && "error" in discount) return { error: discount.error };
    const percent = discount ? discount.percent : 0;

    // 1) Revalidar cada línea contra Supabase (precio y stock reales).
    const supabase = publicClient();
    const ids = [...new Set(data.items.map((i) => i.variantId))];
    const { data: rows, error } = await supabase
      .from("product_variants")
      .select("id, price_cents, currency, stock, title, products!inner ( handle, title, status, tags, is_custom, product_images ( url, position ) )")
      .in("id", ids);
    if (error) return { error: `No se pudo validar el carrito: ${error.message}` };

    const byId = new Map((rows as unknown as VariantRow[]).map((r) => [r.id, r]));

    // Primero se validan todas las líneas; después se aplica la promoción de
    // fundas (la más cara a precio completo, el resto con −25 %).
    type Line = { item: (typeof data.items)[number]; v: VariantRow; unitCents: number; isCase: boolean };
    const lines: Line[] = [];
    for (const item of data.items) {
      const v = byId.get(item.variantId);
      if (!v || !v.products || v.products.status !== "active") {
        return { error: "Uno de los productos ya no está disponible. Actualiza tu bolsa." };
      }
      if (v.stock < item.quantity) {
        return {
          error: `Sin stock suficiente de "${v.products.title}" (quedan ${v.stock}).`,
        };
      }
      lines.push({
        item,
        v,
        unitCents: applyPercentDiscount(lineBaseCents(v, item), percent),
        isCase: isCaseProduct(v.products.tags, { custom: !!v.products.is_custom || !!item.customDesignId }),
      });
    }
    {
      const stockError = await checkCaseModelStock(supabase, lines);
      if (stockError) return { error: stockError };
    }
    const split = splitMultiCaseDiscount(
      lines.map((l) => ({
        unitCents: l.unitCents,
        quantity: l.item.quantity,
        isCase: l.isCase,
        isGift: isScreenProtector(l.v.products?.tags, l.v.products?.title),
      })),
    );

    const lineItems: unknown[] = [];
    let subtotal = 0; // ya con el código y la promoción aplicados
    let originalSubtotal = 0;
    let codeSubtotal = 0; // solo con el código de descuento
    let caseCount = 0;
    lines.forEach(({ item, v, unitCents, isCase }, idx) => {
      const products = v.products!;
      const promoUnit = applyPercentDiscount(unitCents, MULTI_CASE_DISCOUNT_PERCENT);
      const { fullQty, discountedQty, freeQty } = split[idx];
      subtotal += unitCents * fullQty + promoUnit * discountedQty;
      codeSubtotal += unitCents * item.quantity;
      originalSubtotal += lineBaseCents(v, item) * item.quantity;
      if (isCase) caseCount += item.quantity;

      const img = [...(products.product_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url;
      const isDefault = !v.title || v.title === "Default Title";
      const name = isDefault ? products.title : `${products.title} — ${v.title}`;

      // Atributos legibles (marca/modelo/diseño) para mostrar y para el pedido.
      const attrs = item.attributes ?? [];
      const attrText = attrs
        .filter((a) => !a.value.startsWith("http"))
        .map((a) => `${a.key}: ${a.value}`)
        .join(" · ");
      const discountText = discount ? `Descuento ${discount.code} (−${percent} %)` : "";
      // Stripe admite como mucho 500 caracteres por valor. Sin los enlaces largos
      // (imagen del diseño personalizado, que ya está en custom_design_id) y, si
      // aun así no cabe, quitando atributos del final: siempre JSON válido, para
      // que el pedido conserve Modelo y Tipo (MagSafe).
      let keptAttrs = JSON.stringify(attrs).length <= 490 ? attrs : attrs.filter((a) => !a.value.startsWith("http"));
      let attrsMeta = keptAttrs.length ? JSON.stringify(keptAttrs) : "";
      while (attrsMeta.length > 490 && keptAttrs.length > 0) {
        keptAttrs = keptAttrs.slice(0, -1);
        attrsMeta = keptAttrs.length ? JSON.stringify(keptAttrs) : "";
      }
      const metadata = {
        variant_id: v.id,
        ...(item.customDesignId ? { custom_design_id: item.customDesignId } : {}),
        ...(attrsMeta ? { attrs: attrsMeta } : {}),
      };
      const pushLine = (quantity: number, unit: number, promo: boolean, gift = false) => {
        if (quantity <= 0) return;
        const description = [attrText, gift ? "" : discountText, promo ? PROMO_LABEL : "", gift ? `Regalo por comprar ${GIFT_MIN_CASES} fundas` : ""]
          .filter(Boolean)
          .join(" · ");
        lineItems.push({
          quantity,
          price_data: {
            currency: (v.currency || "eur").toLowerCase(),
            unit_amount: unit,
            product_data: {
              name: gift ? `${name}${GIFT_SUFFIX}` : promo ? `${name}${PROMO_SUFFIX}` : name,
              ...(description ? { description } : {}),
              ...(img ? { images: [img] } : {}),
              metadata,
            },
          },
        });
      };
      pushLine(fullQty, unitCents, false);
      pushLine(discountedQty, promoUnit, true);
      pushLine(freeQty, 0, false, true);
    });

    // 2) Envío (con las tarifas del admin; gratis si el pedido lleva una funda).
    const settings = await loadShippingSettings(supabase);
    const ship = computeShippingCents(
      data.deliveryMethod,
      // A domicilio la dirección se pone en Stripe: tarifa peninsular.
      { postalCode: stripeCollects ? undefined : data.shippingPostalCode, subtotalCents: subtotal, caseCount },
      settings,
    );
    // A domicilio el envío va como "opción de envío" de Stripe, para que en la
    // pantalla de pago se lea "Envío a domicilio · 24/48 h — Gratis".
    if (ship > 0 && !stripeCollects) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: ship,
          product_data: {
            name:
              data.deliveryMethod === "nacex_point"
                ? "Recogida en punto"
                : HOME_DELIVERY_LABEL,
          },
        },
      });
    }

    const discountCents = originalSubtotal - codeSubtotal;
    const promoCents = codeSubtotal - subtotal;

    // 3) Parámetros de la sesión de Stripe Checkout (hosted).
    const params: Record<string, unknown> = {
      mode: "payment",
      locale: "es",
      // Sin payment_method_types: Stripe muestra los métodos activados en
      // Stripe → Configuración → Métodos de pago (tarjeta, Apple Pay, PayPal,
      // Bizum, Klarna…). El webhook solo da el pedido por pagado cuando
      // payment_status = "paid" (también en pagos asíncronos).
      line_items: lineItems,
      // Ofertas después de pagar: Stripe guarda la tarjeta (también Apple Pay y
      // Google Pay) para poder añadir una funda al pedido con un clic. Solo en
      // tarjeta, para no esconder PayPal, Bizum ni Klarna.
      customer_creation: "always",
      payment_method_options: { card: { setup_future_usage: "off_session" } },
      custom_text: {
        submit: {
          message:
            "Guardamos tu tarjeta de forma segura con Stripe para que, si quieres, puedas añadir una oferta a este pedido con un clic. Nunca te cobraremos nada que no pidas.",
        },
      },
      // Si el correo ya lo escribió en nuestra página, Stripe no lo vuelve a pedir.
      ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.customerEmail ?? "").trim())
        ? { customer_email: String(data.customerEmail).trim() }
        : {}),
      // Envío a domicilio: dirección y teléfono en la pantalla de Stripe.
      ...(stripeCollects
        ? {
            shipping_address_collection: { allowed_countries: ["ES"] },
            phone_number_collection: { enabled: true },
            shipping_options: [
              {
                shipping_rate_data: {
                  type: "fixed_amount",
                  display_name: ship === 0 ? "Envío gratis · 24/48 h" : "Envío a domicilio · 24/48 h",
                  fixed_amount: { amount: ship, currency: "eur" },
                  delivery_estimate: {
                    minimum: { unit: "business_day", value: 1 },
                    maximum: { unit: "business_day", value: 2 },
                  },
                },
              },
            ],
          }
        : {}),
      metadata: {
        delivery_method: data.deliveryMethod,

        customer_name: data.customerName ?? "",
        customer_email: data.customerEmail ?? "",
        customer_phone: data.customerPhone ?? "",

        shipping_address: data.shippingAddress ?? "",
        shipping_postal_code: data.shippingPostalCode ?? "",
        shipping_city: data.shippingCity ?? "",
        shipping_province: data.shippingProvince ?? "",
        shipping_country: data.shippingCountry ?? "",

        ...(data.deliveryMethod === "nacex_point"
          ? {
              nacex_postal_code: data.nacexPostalCode ?? "",
              nacex_address: data.nacexAddress ?? "",
            }
          : {}),

        ...(discount
          ? {
              discount_code: discount.code,
              discount_percent: String(percent),
              discount_cents: String(discountCents),
            }
          : {}),
        ...(promoCents > 0 ? { promo_cents: String(promoCents) } : {}),
        ...(await metaTrackingMetadata()),
      },
      // La página de pago caduca a las 2 h si no se paga: entonces se manda un
      // único recordatorio de "pedido a medias" (ver api.stripe-webhook).
      expires_at: Math.floor(Date.now() / 1000) + 2 * 60 * 60,
      success_url: `${base}/checkout/exito?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/checkout`,
    };

    const body = new URLSearchParams(toStripePairs(params)).toString();

    // 4) Crear la sesión vía API REST de Stripe.
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const session = await res.json();
    if (!res.ok) {
      const msg = session?.error?.message ?? `Stripe HTTP ${res.status}`;
      return { error: `No se pudo iniciar el pago: ${msg}` };
    }
    if (!session.url) return { error: "Stripe no devolvió una URL de pago." };
    return { url: session.url as string };
  });

// ============================================================================
// Pedido en EFECTIVO para recogida en tienda (sin Stripe).
//
// Revalida el carrito contra Supabase (precio/stock/activo), crea el pedido con
// payment_method='cash' + payment_status='pending' y descuenta stock de forma
// atómica (misma RPC que el pago con tarjeta). Devuelve una referencia
// `cash_...` que hace de identificador del pedido (para éxito / mis pedidos).
// ============================================================================
const CashInputSchema = z.object({
  items: z.array(ItemSchema).min(1),
  customerName: z.string().trim().min(1, "El nombre es obligatorio").max(120),
  phone: z.string().trim().min(3, "El teléfono es obligatorio").max(40),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  discountCode: z.string().trim().max(60).optional(),
});

export type CashOrderResult = { ref: string } | { error: string };

export const createCashPickupOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => CashInputSchema.parse(d))
  .handler(async ({ data }): Promise<CashOrderResult> => {
    const discount = await resolveDiscount(data.discountCode);
    if (discount && "error" in discount) return { error: discount.error };
    const percent = discount ? discount.percent : 0;

    const supabase = publicClient();
    const ids = [...new Set(data.items.map((i) => i.variantId))];
    const { data: rows, error } = await supabase
      .from("product_variants")
      .select("id, price_cents, currency, stock, title, products!inner ( handle, title, status, tags, is_custom )")
      .in("id", ids);
    if (error) return { error: `No se pudo validar el carrito: ${error.message}` };

    const byId = new Map((rows as unknown as VariantRow[]).map((r) => [r.id, r]));

    type CashLine = { item: (typeof data.items)[number]; v: VariantRow; unitCents: number; isCase: boolean };
    const lines: CashLine[] = [];
    for (const item of data.items) {
      const v = byId.get(item.variantId);
      if (!v || !v.products || v.products.status !== "active") {
        return { error: "Uno de los productos ya no está disponible. Actualiza tu bolsa." };
      }
      if (v.stock < item.quantity) {
        return { error: `Sin stock suficiente de "${v.products.title}" (quedan ${v.stock}).` };
      }
      lines.push({
        item,
        v,
        unitCents: applyPercentDiscount(lineBaseCents(v, item), percent),
        isCase: isCaseProduct(v.products.tags, { custom: !!v.products.is_custom || !!item.customDesignId }),
      });
    }
    {
      const stockError = await checkCaseModelStock(supabase, lines);
      if (stockError) return { error: stockError };
    }
    const split = splitMultiCaseDiscount(
      lines.map((l) => ({
        unitCents: l.unitCents,
        quantity: l.item.quantity,
        isCase: l.isCase,
        isGift: isScreenProtector(l.v.products?.tags, l.v.products?.title),
      })),
    );

    let subtotal = 0;
    let originalSubtotal = 0;
    let codeSubtotal = 0;
    const rpcItems: Array<Record<string, unknown>> = [];
    lines.forEach(({ item, v, unitCents }, idx) => {
      const products = v.products!;
      const promoUnit = applyPercentDiscount(unitCents, MULTI_CASE_DISCOUNT_PERCENT);
      const { fullQty, discountedQty, freeQty } = split[idx];
      subtotal += unitCents * fullQty + promoUnit * discountedQty;
      codeSubtotal += unitCents * item.quantity;
      originalSubtotal += lineBaseCents(v, item) * item.quantity;
      const isDefault = !v.title || v.title === "Default Title";
      const name = isDefault ? products.title : `${products.title} — ${v.title}`;
      const base = {
        variant_id: v.id,
        product_handle: products.handle,
        attributes: item.attributes ?? [],
        ...(item.customDesignId ? { custom_design_id: item.customDesignId } : {}),
      };
      if (fullQty > 0) rpcItems.push({ ...base, title: name, unit_price_cents: unitCents, quantity: fullQty });
      if (discountedQty > 0)
        rpcItems.push({ ...base, title: `${name}${PROMO_SUFFIX}`, unit_price_cents: promoUnit, quantity: discountedQty });
      if (freeQty > 0)
        rpcItems.push({ ...base, title: `${name}${GIFT_SUFFIX}`, unit_price_cents: 0, quantity: freeQty });
    });

    const discountNote = discount
      ? discountNoteText(discount.code, percent, originalSubtotal - codeSubtotal)
      : null;

    const currency = ((rows as unknown as VariantRow[])[0]?.currency || "eur").toUpperCase();
    const ref = `cash_${crypto.randomUUID()}`;

    // Cliente con service role: crea el pedido y descuenta stock (atómico).
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { error: rpcErr } = await (admin as any).rpc("process_paid_order", {
      _session_id: ref,
      _payment_intent: null,
      _email: data.email || null,
      _name: data.customerName,
      _phone: data.phone,
      _address: null,
      _delivery_method: "pickup",
      _currency: currency,
      _subtotal_cents: subtotal,
      _shipping_cents: 0,
      _total_cents: subtotal,
      _items: rpcItems,
    });
    if (rpcErr) {
      console.error("[cash-order] RPC falló:", rpcErr.message);
      return { error: "No se pudo registrar el pedido. Inténtalo de nuevo." };
    }

    // Marcar el código como usado.
    if (discount) {
      const { redeemDiscountCode } = await import("@/lib/discount.server");
      await redeemDiscountCode(discount.code, ref);
    }

    // Confirmación al cliente. En pedidos de pago en tienda,
    // el pago queda pendiente hasta que el cliente recoge el pedido.
    if (data.email) {
      try {
        await sendOrderConfirmationEmail({
          to: data.email,
          customerName: data.customerName,
          items: rpcItems.map((i) => ({
            title: String(i.title),
            quantity: Number(i.quantity),
            unit_price_cents: Number(i.unit_price_cents),
            attributes:
              (i.attributes as Array<{ key: string; value: string }>) ?? [],
          })),
          currency,
          subtotalCents: subtotal,
          shippingCents: 0,
          totalCents: subtotal,
          paymentPending: true,
          discountNote,
        });
      } catch (err) {
        console.error("[cash-order] Error enviando confirmación al cliente:", err);
      }
    }
    // Aviso al administrador (mejor esfuerzo; no bloquea la confirmación).
    try {
      const { data: settingsRow } = await admin
        .from("shop_settings")
        .select("notify_email")
        .eq("id", "default")
        .maybeSingle();

      const notifyEmail =
        (settingsRow?.notify_email as string | null) ||
        process.env.ADMIN_NOTIFY_EMAIL ||
        "";

      if (notifyEmail) {
        const { sendAdminOrderNotification } = await import("@/lib/email");

        const customDesignIds = rpcItems
          .map((i) => i.custom_design_id)
          .filter((id): id is string => Boolean(id));

        let designs: Array<{
          id: string;
          model: string | null;
          image_url: string | null;
          preview_url: string | null;
          text_content: string | null;
          font: string | null;
          color: string | null;
        }> = [];

        if (customDesignIds.length > 0) {
          const { data } = await admin
            .from("custom_designs")
            .select(
              "id, model, image_url, preview_url, text_content, font, color"
            )
            .in("id", customDesignIds);

          designs = data ?? [];
        }

        await sendAdminOrderNotification({
          to: notifyEmail,
          customerName: data.customerName,
          customerEmail: data.email || null,
          phone: data.phone,
          deliveryMethod: "pickup",
          address: null,
          paymentNote: `Pago en EFECTIVO — PENDIENTE de cobro en tienda (${(
            subtotal / 100
          ).toFixed(2)} ${currency})`,
          discountNote,
          items: rpcItems.map((i) => {
            const design = designs.find(
              (d) => d.id === i.custom_design_id
            );

            return {
              title: String(i.title),
              quantity: Number(i.quantity),
              unit_price_cents: Number(i.unit_price_cents),
              attributes:
                (i.attributes as Array<{ key: string; value: string }>) ?? [],
              handle: (i.product_handle as string | null) ?? null,
              design: design
                ? {
                    model: design.model,
                    text: design.text_content,
                    font: design.font,
                    color: design.color,
                    previewUrl:
                      design.preview_url ||
                      design.image_url ||
                      null,
                  }
                : null,
            };
          }),
          currency,
          subtotalCents: subtotal,
          shippingCents: 0,
          totalCents: subtotal,
        });
      }
    } catch {
      /* el correo no debe bloquear el pedido */
    }

    return { ref };
  });
