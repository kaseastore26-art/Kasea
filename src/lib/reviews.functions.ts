/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Opiniones de clientes — server functions.
//
// Públicas:
//   getReviewsPublic          opiniones PUBLICADAS + resumen (nota, barras).
//   getReviewSummariesPublic  nota y nº de opiniones por funda (para la tienda).
//   getReviewForm             datos de la página /opinion/<pedido> del correo.
//   submitOrderReviews        guarda las opiniones del correo (verificadas).
//   submitWebReview           botón "Escribir una opinión" de la ficha.
// Admin (Admin → Opiniones / Pedidos):
//   listReviewsAdmin, setReviewStatus, replyToReview, deleteReview,
//   requestReviewForOrderAdmin, bulkRequestReviewsAdmin.
//
// TODAS las opiniones entran como "pending": solo se ven en la web cuando el
// admin las publica.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AuthedContext = { supabase: any; userId: string };

async function assertAdmin(ctx: AuthedContext) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: se requiere rol de administrador.");
}

async function db(): Promise<any> {
  const { adminDb } = await import("@/lib/reviews.server");
  return adminDb();
}

/** "Natalia Ramos García" → "Natalia R." (privacidad en la web). */
export function publicName(full: string): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Cliente";
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  return parts[1] ? `${first} ${parts[1].charAt(0).toUpperCase()}.` : first;
}

export interface PublicReview {
  id: string;
  author: string;
  date: string;
  rating: number;
  body: string;
  photo: string | null;
  verified: boolean;
  productHandle: string | null;
  productTitle: string | null;
  reply: string | null;
}

export interface ReviewSummary {
  avg: number;
  count: number;
  /** Nº de opiniones de 1★ a 5★ (índice 0 = 1★). */
  dist: [number, number, number, number, number];
}

function summarize(rows: Array<{ rating: number }>): ReviewSummary {
  const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const r of rows) {
    const n = Math.min(5, Math.max(1, Math.round(r.rating)));
    dist[n - 1]++;
    sum += n;
  }
  return { avg: rows.length ? Math.round((sum / rows.length) * 10) / 10 : 0, count: rows.length, dist };
}

// ---------------------------------------------------------------------------
// Fotos (llegan ya reducidas a WebP desde el navegador como data URL)
// ---------------------------------------------------------------------------
const PhotoSchema = z
  .string()
  .max(2_800_000)
  .regex(/^data:image\/(webp|jpeg|png);base64,/)
  .optional()
  .nullable();

async function uploadPhoto(dbc: any, dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl) return null;
  const m = /^data:(image\/(webp|jpeg|png));base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0));
  if (bytes.length > 2_000_000) return null;
  const ext = m[2] === "jpeg" ? "jpg" : m[2];
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await dbc.storage
    .from("review-photos")
    .upload(path, bytes, { contentType: m[1], cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("[opiniones] no se pudo subir la foto:", error.message);
    return null;
  }
  return dbc.storage.from("review-photos").getPublicUrl(path).data.publicUrl as string;
}

// ===========================================================================
// PÚBLICAS
// ===========================================================================
export const getReviewsPublic = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ handle: z.string().max(200).optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    const empty = {
      summary: summarize([]),
      product: summarize([]),
      reviews: [] as PublicReview[],
    };
    try {
      const dbc = await db();
      const { data: rows, error } = await dbc
        .from("reviews")
        .select("id, author_name, created_at, published_at, rating, body, photo_url, verified, product_handle, product_title, reply")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) return empty;
      const all = (rows ?? []) as any[];
      const reviews: PublicReview[] = all.map((r) => ({
        id: r.id,
        author: publicName(r.author_name),
        date: r.created_at,
        rating: r.rating,
        body: r.body ?? "",
        photo: r.photo_url ?? null,
        verified: !!r.verified,
        productHandle: r.product_handle ?? null,
        productTitle: r.product_title ?? null,
        reply: r.reply ?? null,
      }));
      return {
        summary: summarize(all),
        product: summarize(data.handle ? all.filter((r) => r.product_handle === data.handle) : []),
        reviews,
      };
    } catch {
      return empty;
    }
  });

export const getReviewSummariesPublic = createServerFn({ method: "GET" }).handler(
  async (): Promise<Record<string, { avg: number; count: number }>> => {
    try {
      const dbc = await db();
      const { data: rows, error } = await dbc
        .from("reviews")
        .select("product_handle, rating")
        .eq("status", "published")
        .limit(5000);
      if (error) return {};
      const by = new Map<string, Array<{ rating: number }>>();
      for (const r of (rows ?? []) as any[]) {
        if (!r.product_handle) continue;
        const list = by.get(r.product_handle) ?? [];
        list.push(r);
        by.set(r.product_handle, list);
      }
      const out: Record<string, { avg: number; count: number }> = {};
      for (const [h, list] of by) {
        const s = summarize(list);
        out[h] = { avg: s.avg, count: s.count };
      }
      return out;
    } catch {
      return {};
    }
  },
);

const OrderTokenSchema = z.object({ orderId: z.string().uuid(), t: z.string().min(10).max(64) });

export const getReviewForm = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => OrderTokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { verifyOrderReview, reviewableItems } = await import("@/lib/reviews.server");
    if (!(await verifyOrderReview(data.orderId, data.t))) return { ok: false as const };
    const dbc = await db();
    const { data: order } = await dbc
      .from("orders")
      .select("id, customer_name, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || ["cancelled", "refunded"].includes(order.status)) return { ok: false as const };
    const items = await reviewableItems(dbc, order.id);
    const { data: done } = await dbc.from("reviews").select("product_handle").eq("order_id", order.id);
    const doneSet = new Set(((done ?? []) as any[]).map((r) => r.product_handle));
    return {
      ok: true as const,
      name: (order.customer_name as string | null) ?? "",
      items: items.map((i) => ({ ...i, done: doneSet.has(i.handle) })),
    };
  });

export const submitOrderReviews = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    OrderTokenSchema.extend({
      name: z.string().trim().min(1).max(60),
      reviews: z
        .array(
          z.object({
            handle: z.string().min(1).max(200),
            rating: z.number().int().min(1).max(5),
            body: z.string().trim().max(1500).default(""),
            photo: PhotoSchema,
          }),
        )
        .min(1)
        .max(10),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { verifyOrderReview, reviewableItems, notifyAdminNewReviews } = await import("@/lib/reviews.server");
    if (!(await verifyOrderReview(data.orderId, data.t))) throw new Error("Enlace no válido");
    const dbc = await db();
    const { data: order } = await dbc
      .from("orders")
      .select("id, email, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || ["cancelled", "refunded"].includes(order.status)) throw new Error("Pedido no válido");
    const items = await reviewableItems(dbc, order.id);
    const byHandle = new Map(items.map((i) => [i.handle, i]));
    const saved: Array<{ author: string; rating: number; body: string; product: string }> = [];
    for (const r of data.reviews) {
      const item = byHandle.get(r.handle);
      if (!item) continue;
      const photo = await uploadPhoto(dbc, r.photo);
      const { error } = await dbc.from("reviews").insert({
        order_id: order.id,
        product_handle: item.handle,
        product_title: item.title,
        author_name: data.name,
        email: order.email ?? null,
        rating: r.rating,
        body: r.body,
        photo_url: photo,
        verified: true,
        source: "email",
        status: "pending",
      });
      // Si ya había opinado de esa funda, se ignora (índice único).
      if (!error) saved.push({ author: data.name, rating: r.rating, body: r.body, product: item.title });
    }
    if (saved.length) await notifyAdminNewReviews(dbc, saved);
    return { ok: true, saved: saved.length };
  });

export const submitWebReview = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        handle: z.string().min(1).max(200),
        name: z.string().trim().min(1).max(60),
        email: z.string().trim().email().max(200),
        rating: z.number().int().min(1).max(5),
        body: z.string().trim().min(3).max(1500),
        photo: PhotoSchema,
        /** Campo trampa: las personas no lo ven; los robots lo rellenan. */
        website: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (data.website) return { ok: true }; // robot: fingimos que todo ha ido bien
    const dbc = await db();
    // Freno anti-spam: máximo 3 opiniones por correo al día.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await dbc
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("email", data.email.toLowerCase())
      .gte("created_at", since);
    if ((count ?? 0) >= 3) return { ok: true };
    const { data: prod } = await dbc.from("products").select("title").eq("handle", data.handle).maybeSingle();
    const photo = await uploadPhoto(dbc, data.photo);
    const { error } = await dbc.from("reviews").insert({
      product_handle: data.handle,
      product_title: prod?.title ?? null,
      author_name: data.name,
      email: data.email.toLowerCase(),
      rating: data.rating,
      body: data.body,
      photo_url: photo,
      verified: false,
      source: "web",
      status: "pending",
    });
    if (error) throw new Error("No se pudo guardar tu opinión. Inténtalo de nuevo.");
    const { notifyAdminNewReviews } = await import("@/lib/reviews.server");
    await notifyAdminNewReviews(dbc, [
      { author: data.name, rating: data.rating, body: data.body, product: prod?.title ?? data.handle },
    ]);
    return { ok: true };
  });

// ===========================================================================
// ADMIN
// ===========================================================================
export const listReviewsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ status: z.enum(["pending", "published", "rejected"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const { data: rows, error } = await dbc
      .from("reviews")
      .select("*")
      .eq("status", data.status)
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw new Error(error.message);
    const counts = { pending: 0, published: 0, rejected: 0 };
    const { data: all } = await dbc.from("reviews").select("status").limit(10000);
    for (const r of (all ?? []) as any[]) if (r.status in counts) counts[r.status as keyof typeof counts]++;
    return { reviews: (rows ?? []) as any[], counts };
  });

export const setReviewStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), status: z.enum(["pending", "published", "rejected"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const { error } = await dbc
      .from("reviews")
      .update({
        status: data.status,
        published_at: data.status === "published" ? new Date().toISOString() : null,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const replyToReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), reply: z.string().trim().max(1500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const { error } = await dbc
      .from("reviews")
      .update({ reply: data.reply || null, replied_at: data.reply ? new Date().toISOString() : null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const { error } = await dbc.from("reviews").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const requestReviewForOrderAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const { data: order } = await dbc
      .from("orders")
      .select("id, email, customer_name, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) throw new Error("Pedido no encontrado");
    if (!order.email) throw new Error("Este pedido no tiene correo");
    if (["cancelled", "refunded"].includes(order.status)) throw new Error("El pedido está cancelado o reembolsado");
    const { sendReviewRequestForOrder } = await import("@/lib/reviews.server");
    const ok = await sendReviewRequestForOrder(dbc, order);
    if (!ok) throw new Error("Este pedido no tiene fundas para valorar");
    return { ok: true, at: new Date().toISOString() };
  });

/** Pide opinión a los pedidos ya enviados/entregados a los que nunca se les pidió. */
export const bulkRequestReviewsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ dryRun: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const dbc = await db();
    const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
    const { data: orders, error } = await dbc
      .from("orders")
      .select("id, email, customer_name")
      .in("status", ["fulfilled", "delivered"])
      .is("review_requested_at", null)
      .not("email", "is", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    // Un correo por persona aunque tenga varios pedidos.
    const seen = new Set<string>();
    const list = ((orders ?? []) as any[]).filter((o) => {
      const e = String(o.email).toLowerCase();
      if (seen.has(e)) return false;
      seen.add(e);
      return true;
    });
    if (data.dryRun) return { count: list.length, sent: 0, remaining: list.length };
    const { sendReviewRequestForOrder } = await import("@/lib/reviews.server");
    let sent = 0;
    // Por tandas de 30 para no hacer esperar demasiado (se puede repetir).
    const batch = list.slice(0, 30);
    for (const o of batch) {
      try {
        if (await sendReviewRequestForOrder(dbc, o)) sent++;
      } catch (e) {
        console.error("[opiniones] envío masivo:", e instanceof Error ? e.message : e);
      }
      // El servicio de correo admite pocos envíos por segundo.
      await new Promise((r) => setTimeout(r, 700));
    }
    // Los demás pedidos de las mismas personas quedan como "ya pedido".
    const batchEmails = new Set(batch.map((o) => String(o.email).toLowerCase()));
    const others = ((orders ?? []) as any[])
      .filter((o) => !batch.includes(o) && batchEmails.has(String(o.email).toLowerCase()))
      .map((o) => o.id);
    if (others.length) {
      await dbc.from("orders").update({ review_requested_at: new Date().toISOString() }).in("id", others);
    }
    return { count: list.length, sent, remaining: Math.max(0, list.length - batch.length) };
  });
