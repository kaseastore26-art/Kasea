/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Ofertas después de pagar — lógica de servidor compartida (funciones del
// navegador y webhook de Stripe). Nunca se importa desde el navegador.
// ============================================================================
import { isCaseProduct } from "@/lib/pricing";
import { COMBO_HANDLES } from "@/lib/combos";

/** Pantalla 1: una funda con este descuento. */
export const UPSELL_STEP1_PERCENT = 15;
/** Pantalla 2: varias fundas con este descuento. */
export const UPSELL_STEP2_PERCENT = 20;
/** Minutos reales que dura cada oferta. */
export const UPSELL_STEP1_MINUTES = 5;
export const UPSELL_STEP2_MINUTES = 3;
/** Fundas en la pantalla 2. */
export const UPSELL_STEP2_COUNT = 4;
/** Solo se ofrece en pedidos recién hechos (minutos). */
export const UPSELL_ORDER_MAX_AGE_MIN = 30;

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export type UpsellOrder = {
  id: string;
  created_at: string;
  status: string;
  email: string | null;
  customer_name: string | null;
  phone: string | null;
  delivery_method: string | null;
  shipping_address: any;
  currency: string | null;
  stripe_session_id: string;
  stripe_payment_intent: string | null;
  order_items: Array<{ variant_id: string | null; attributes: any }>;
};

export async function loadOrderBySession(sessionId: string): Promise<UpsellOrder | null> {
  const db = await admin();
  const { data } = await db
    .from("orders")
    .select(
      "id, created_at, status, email, customer_name, phone, delivery_method, shipping_address, currency, stripe_session_id, stripe_payment_intent, order_items(variant_id, attributes)",
    )
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  return (data as UpsellOrder) ?? null;
}

export function isCashOrder(o: UpsellOrder): boolean {
  return o.stripe_session_id.startsWith("cash_");
}

/** El pedido admite ofertas: pagado/registrado, no cancelado y recién hecho. */
export function orderEligible(o: UpsellOrder): boolean {
  if (o.status !== "paid") return false;
  const age = Date.now() - new Date(o.created_at).getTime();
  return age >= 0 && age < UPSELL_ORDER_MAX_AGE_MIN * 60_000;
}

/** Modelo y tipo (normal / MagSafe) de la primera funda del pedido. */
export function orderPhone(o: UpsellOrder): { model: string | null; magsafe: boolean } {
  for (const it of o.order_items ?? []) {
    const attrs: Array<{ key: string; value: string }> = Array.isArray(it.attributes) ? it.attributes : [];
    const model = attrs.find((a) => a.key === "Modelo")?.value?.trim();
    if (model && model.startsWith("iPhone")) {
      return { model, magsafe: attrs.some((a) => a.key === "Tipo" && a.value === "MagSafe") };
    }
  }
  return { model: null, magsafe: false };
}

export type UpsellProduct = {
  id: string;
  handle: string;
  title: string;
  image: string | null;
  variantId: string;
  priceCents: number;
};

type CatalogRow = {
  id: string;
  handle: string;
  title: string;
  tags: string[] | null;
  product_variants: Array<{ id: string; price_cents: number; stock: number; position: number }>;
  product_images: Array<{ url: string; position: number }>;
  product_collections: Array<{ collection_id: string }>;
};

/** Fundas del catálogo que se pueden ofrecer, ordenadas de más a menos vendidas. */
async function rankedCases(): Promise<Array<UpsellProduct & { collections: string[] }>> {
  const db = await admin();
  const [prodRes, rankRes] = await Promise.all([
    db
      .from("products")
      .select(
        "id, handle, title, tags, product_variants(id, price_cents, stock, position), product_images(url, position), product_collections(collection_id)",
      )
      .eq("status", "active")
      .eq("is_custom", false)
      .order("position", { ascending: true }),
    db.rpc("product_sales_ranking"),
  ]);
  const units = new Map<string, number>(
    ((rankRes.data ?? []) as Array<{ product_id: string; units: number }>).map((r) => [r.product_id, Number(r.units)]),
  );
  const out: Array<UpsellProduct & { collections: string[]; units: number; pos: number }> = [];
  ((prodRes.data ?? []) as CatalogRow[]).forEach((p, pos) => {
    if (COMBO_HANDLES.includes(p.handle)) return;
    if (!isCaseProduct(p.tags)) return;
    const v = [...(p.product_variants ?? [])].sort((a, b) => a.position - b.position).find((x) => x.stock > 0);
    if (!v) return;
    const img = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null;
    out.push({
      id: p.id,
      handle: p.handle,
      title: p.title,
      image: img,
      variantId: v.id,
      priceCents: v.price_cents,
      collections: (p.product_collections ?? []).map((c) => c.collection_id),
      units: units.get(p.id) ?? 0,
      pos,
    });
  });
  // Más vendidas primero; a igualdad, el orden del catálogo.
  return out.sort((a, b) => b.units - a.units || a.pos - b.pos);
}

/** Productos comprados en el pedido (por id de producto). */
async function boughtProductIds(o: UpsellOrder): Promise<string[]> {
  const variantIds = (o.order_items ?? []).map((i) => i.variant_id).filter(Boolean) as string[];
  if (!variantIds.length) return [];
  const db = await admin();
  const { data } = await db.from("product_variants").select("product_id").in("id", variantIds);
  return [...new Set(((data ?? []) as Array<{ product_id: string }>).map((r) => r.product_id))];
}

/**
 * Elige las fundas a ofrecer:
 *   pantalla 1 → la más vendida de la MISMA colección que lo comprado; si no
 *                hay, la más vendida de la tienda.
 *   pantalla 2 → 2 parecidas + las más vendidas hasta llegar a 4.
 * Nunca repite lo comprado ni lo ya ofrecido.
 */
export async function chooseProducts(o: UpsellOrder, step: 1 | 2, exclude: string[] = []): Promise<string[]> {
  const [all, bought] = await Promise.all([rankedCases(), boughtProductIds(o)]);
  const skip = new Set([...bought, ...exclude]);
  const boughtCollections = new Set(all.filter((p) => bought.includes(p.id)).flatMap((p) => p.collections));
  // Las colecciones de lo comprado pueden no estar en `all` (p. ej. sin stock): se leen aparte.
  if (bought.length) {
    const db = await admin();
    const { data } = await db.from("product_collections").select("collection_id").in("product_id", bought);
    ((data ?? []) as Array<{ collection_id: string }>).forEach((r) => boughtCollections.add(r.collection_id));
  }
  const pool = all.filter((p) => !skip.has(p.id));
  const similar = pool.filter((p) => p.collections.some((c) => boughtCollections.has(c)));
  if (step === 1) {
    const pick = similar[0] ?? pool[0];
    return pick ? [pick.id] : [];
  }
  const picked: string[] = [];
  for (const p of similar.slice(0, 2)) picked.push(p.id);
  for (const p of pool) {
    if (picked.length >= UPSELL_STEP2_COUNT) break;
    if (!picked.includes(p.id)) picked.push(p.id);
  }
  return picked;
}

/** Datos para pintar las fundas de una oferta (en el orden guardado). */
export async function productsByIds(ids: string[]): Promise<UpsellProduct[]> {
  if (!ids.length) return [];
  const all = await rankedCases();
  const byId = new Map(all.map((p) => [p.id, p]));
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((p) => ({ id: p!.id, handle: p!.handle, title: p!.title, image: p!.image, variantId: p!.variantId, priceCents: p!.priceCents }));
}

/** Stock de fundas de un modelo y tipo (normal / MagSafe). */
export async function caseModelStock(model: string, magsafe: boolean): Promise<number> {
  const db = await admin();
  const r = await db.from("case_model_stock").select("stock, stock_magsafe").eq("model", model).maybeSingle();
  if (r.error) {
    if (magsafe) return 0;
    const r2 = await db.from("case_model_stock").select("stock").eq("model", model).maybeSingle();
    return Number(r2.data?.stock ?? 0);
  }
  return Number((magsafe ? r.data?.stock_magsafe : r.data?.stock) ?? 0);
}

/** Todos los modelos con stock para un tipo. */
export async function modelsWithStock(magsafe: boolean): Promise<string[]> {
  const db = await admin();
  const r = await db.from("case_model_stock").select("model, stock, stock_magsafe");
  if (r.error) {
    if (magsafe) return [];
    const r2 = await db.from("case_model_stock").select("model, stock");
    return ((r2.data ?? []) as any[]).filter((x) => Number(x.stock) > 0).map((x) => x.model);
  }
  return ((r.data ?? []) as any[])
    .filter((x) => Number(magsafe ? x.stock_magsafe : x.stock) > 0)
    .map((x) => x.model);
}

export type UpsellItem = {
  variant_id: string;
  product_handle: string;
  title: string;
  unit_price_cents: number;
  quantity: number;
  attributes: Array<{ key: string; value: string }>;
};

/** Añade la funda al pedido (idempotente por `ref`) y avisa a la tienda. */
export async function applyUpsell(args: {
  ref: string;
  order: UpsellOrder;
  offerId: string | null;
  productId: string | null;
  item: UpsellItem;
  paymentNote: string;
}): Promise<{ ok: boolean; already?: boolean }> {
  const db = await admin();
  const { data, error } = await db.rpc("apply_upsell", {
    _ref: args.ref,
    _order_id: args.order.id,
    _offer_id: args.offerId,
    _product_id: args.productId,
    _item: args.item,
    _amount: args.item.unit_price_cents * args.item.quantity,
  });
  if (error) {
    console.error("[upsell] apply_upsell falló:", error.message);
    return { ok: false };
  }
  const already = (data as any)?.already_processed === true;
  if (!already) await notifyShop(args.order, args.item, args.paymentNote);
  return { ok: true, already };
}

async function notifyShop(o: UpsellOrder, item: UpsellItem, paymentNote: string) {
  try {
    const db = await admin();
    const { data: settingsRow } = await db.from("shop_settings").select("notify_email").eq("id", "default").maybeSingle();
    const to = (settingsRow?.notify_email as string | null) || process.env.ADMIN_NOTIFY_EMAIL || "";
    if (!to) return;
    const { sendAdminOrderNotification } = await import("@/lib/email");
    const dm = o.delivery_method === "pickup" ? "pickup" : o.delivery_method === "nacex_point" ? "nacex_point" : "delivery";
    await sendAdminOrderNotification({
      to,
      customerName: o.customer_name,
      customerEmail: o.email,
      phone: o.phone,
      deliveryMethod: dm,
      address: o.shipping_address ?? null,
      paymentNote,
      items: [{ title: item.title, quantity: item.quantity, unit_price_cents: item.unit_price_cents, attributes: item.attributes, handle: item.product_handle, design: null }],
      currency: (o.currency || "EUR").toUpperCase(),
      subtotalCents: item.unit_price_cents * item.quantity,
      shippingCents: 0,
      totalCents: item.unit_price_cents * item.quantity,
    });
  } catch (err) {
    console.error("[upsell] aviso a la tienda:", err);
  }
}

/** Llamada a la API de Stripe (form-urlencoded). */
export async function stripeApi(
  method: "GET" | "POST",
  path: string,
  params?: Array<[string, string]>,
  idempotencyKey?: string,
): Promise<{ ok: boolean; body: any }> {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return { ok: false, body: { error: { message: "Falta STRIPE_SECRET_KEY" } } };
  const res = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? new URLSearchParams(params ?? []).toString() : undefined,
  });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
}
