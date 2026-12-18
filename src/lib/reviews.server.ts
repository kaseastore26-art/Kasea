/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Opiniones — utilidades SOLO de servidor.
//
//   - Firma del enlace del correo (/opinion/<pedido>?t=...), para que nadie
//     pueda opinar en nombre de un pedido ajeno.
//   - Envío del correo "¿Qué te ha parecido tu funda?". Sale solo al marcar
//     el pedido como "Entregado" en Admin → Pedidos, o a mano con el botón
//     "Pedir opinión".
// ============================================================================
import { siteUrl } from "@/lib/cart-reminder.server";

const enc = new TextEncoder();

export async function signOrderReview(orderId: string): Promise<string> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || "";
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`kasea-review:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(orderId));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function verifyOrderReview(orderId: string, rawToken: string): Promise<boolean> {
  // El enlace lleva una "k" delante para que el navegador nunca lo lea como número.
  const token = (rawToken ?? "").replace(/^k/, "");
  if (!token || token.length !== 32) return false;
  const good = await signOrderReview(orderId);
  // Comparación de longitud fija.
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= good.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

export async function reviewLink(orderId: string): Promise<string> {
  return `${siteUrl()}/opinion/${orderId}?t=k${await signOrderReview(orderId)}`;
}

export async function adminDb(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export interface ReviewableItem {
  handle: string;
  title: string;
  image: string | null;
}

/** Fundas/productos de un pedido que se pueden valorar (sin regalos ni repetidos). */
export async function reviewableItems(db: any, orderId: string): Promise<ReviewableItem[]> {
  const { data: items } = await db
    .from("order_items")
    .select("product_handle, title, unit_price_cents, variant_id")
    .eq("order_id", orderId);
  const seen = new Set<string>();
  const out: ReviewableItem[] = [];
  const variantIds: string[] = [];
  for (const it of (items ?? []) as any[]) {
    if ((it.unit_price_cents ?? 0) <= 0) continue; // regalos
    if (it.variant_id) variantIds.push(it.variant_id);
  }
  // El handle a veces solo se conoce por la variante.
  const handleByVariant = new Map<string, string>();
  if (variantIds.length) {
    const { data: vs } = await db.from("product_variants").select("id, products(handle)").in("id", variantIds);
    for (const v of (vs ?? []) as any[]) if (v.products?.handle) handleByVariant.set(v.id, v.products.handle);
  }
  for (const it of (items ?? []) as any[]) {
    if ((it.unit_price_cents ?? 0) <= 0) continue;
    const handle = it.product_handle || (it.variant_id ? handleByVariant.get(it.variant_id) : null);
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    out.push({ handle, title: it.title, image: null });
  }
  if (out.length) {
    const { data: prods } = await db
      .from("products")
      .select("handle, title, product_images(url, position)")
      .in("handle", out.map((o) => o.handle));
    const info = new Map<string, any>();
    for (const p of (prods ?? []) as any[]) info.set(p.handle, p);
    for (const o of out) {
      const p = info.get(o.handle);
      if (!p) continue;
      o.title = p.title || o.title;
      const imgs = [...(p.product_images ?? [])].sort((a: any, b: any) => a.position - b.position);
      o.image = imgs[0]?.url ?? null;
    }
  }
  return out;
}

/**
 * Manda el correo de "danos tu opinión" de un pedido y apunta la fecha.
 * Devuelve false si el pedido no tiene correo o no hay nada que valorar.
 */
export async function sendReviewRequestForOrder(
  db: any,
  order: any,
  opts: { delivered?: boolean } = {},
): Promise<boolean> {
  if (!order?.email) return false;
  const items = await reviewableItems(db, order.id);
  if (!items.length) return false;
  const { sendReviewRequestEmail } = await import("@/lib/email");
  await sendReviewRequestEmail({
    to: order.email,
    customerName: order.customer_name ?? null,
    items: items.map((i) => ({ title: i.title, imageUrl: i.image })),
    reviewUrl: await reviewLink(order.id),
    delivered: !!opts.delivered,
  });
  await db.from("orders").update({ review_requested_at: new Date().toISOString() }).eq("id", order.id);
  return true;
}

/** Aviso al admin de que hay una opinión nueva por revisar. */
export async function notifyAdminNewReviews(
  db: any,
  reviews: Array<{ author: string; rating: number; body: string; product: string }>,
): Promise<void> {
  try {
    const { data } = await db.from("shop_settings").select("notify_email").eq("id", "default").maybeSingle();
    const to = (data?.notify_email as string | null) ?? null;
    if (!to || !reviews.length) return;
    const { sendAdminNewReviewEmail } = await import("@/lib/email");
    await sendAdminNewReviewEmail({ to, reviews, panelUrl: `${siteUrl()}/admin/opiniones` });
  } catch (e) {
    console.error("[opiniones] aviso al admin:", e instanceof Error ? e.message : e);
  }
}
