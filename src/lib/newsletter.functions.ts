/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Novedades (email marketing):
//   spinWheel               ruleta de la web: guarda el correo (con su
//                           consentimiento), sortea el premio EN EL SERVIDOR
//                           con las probabilidades de WHEEL_PRIZES, crea el
//                           código y manda el correo de bienvenida.
//   unsubscribeNewsletter   enlace "darme de baja" de los correos.
//   listSubscribersAdmin    Admin → Suscriptores.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Premios de la ruleta. `weight` = probabilidad real de que toque
 * (todos los premios pueden tocar de verdad).
 *   5 %          ≈ 95,75 %
 *   10 %         1 de cada 50
 *   Cuerda       1 de cada 100
 *   Protector    1 de cada 100
 *   Funda        1 de cada 800
 *   Personalizada 1 de cada 800
 */
export const WHEEL_PRIZES = [
  { id: "p5", label: "5 % de descuento", short: "5 %", percent: 5, weight: 0.9575 },
  { id: "funda", label: "Funda de regalo", short: "Funda de regalo", percent: 0, weight: 1 / 800 },
  { id: "p10", label: "10 % de descuento", short: "10 %", percent: 10, weight: 1 / 50 },
  { id: "protector", label: "Protector de pantalla de regalo", short: "Protector de regalo", percent: 0, weight: 1 / 100 },
  { id: "cuerda", label: "Cuerda de regalo", short: "Cuerda de regalo", percent: 0, weight: 1 / 100 },
  { id: "personalizada", label: "Funda personalizada de regalo", short: "Funda personalizada", percent: 0, weight: 1 / 800 },
] as const;

/** Minutos que dura un código de descuento de la ruleta. */
export const WHEEL_CODE_MINUTES = 20;
/** Días que dura un premio de regalo (se gestiona por WhatsApp). */
const GIFT_DAYS = 30;

function pickPrizeIndex(): number {
  const total = WHEEL_PRIZES.reduce((s, p) => s + p.weight, 0);
  const r = (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * total;
  let acc = 0;
  for (let i = 0; i < WHEEL_PRIZES.length; i++) {
    acc += WHEEL_PRIZES[i].weight;
    if (r < acc) return i;
  }
  return 0;
}

async function adminDb(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const enc = new TextEncoder();
async function sign(email: string): Promise<string> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || "";
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`kasea-news:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(email));
  return "k" + [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function randomCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I para no confundir
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}-` + [...bytes].map((b) => chars[b % chars.length]).join("");
}

async function createDiscountCode(db: any, email: string, percent: number, expires: Date): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = randomCode("RULETA");
    const { error } = await db.from("discount_codes").insert({
      code,
      percent,
      max_uses: 1,
      expires_at: expires.toISOString(),
      active: true,
      note: `Ruleta ${percent} %: ${email}`,
    });
    if (!error) return code;
  }
  throw new Error("No se pudo crear el código");
}

export const spinWheel = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        email: z.string().trim().email().max(200),
        consent: z.literal(true),
        /** Campo trampa: solo lo rellenan los robots. */
        website: z.string().max(200).optional(),
        visitorId: z.string().min(8).max(64).optional(),
        sessionId: z.string().min(8).max(64).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const email = data.email.toLowerCase();
    if (data.website) {
      return { ok: false as const, reason: "error" as const };
    }
    const db = await adminDb();

    const { data: existing, error: readErr } = await db
      .from("newsletter_subscribers")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (readErr) {
      console.error("[ruleta] no se pudo leer suscriptores:", readErr.message);
      return { ok: false as const, reason: "error" as const };
    }
    if (existing) return { ok: false as const, reason: "already" as const };

    const index = pickPrizeIndex();
    const prize = WHEEL_PRIZES[index];
    const isDiscount = prize.percent > 0;
    const expires = new Date(
      Date.now() + (isDiscount ? WHEEL_CODE_MINUTES * 60_000 : GIFT_DAYS * 86_400_000),
    );
    let code: string;
    try {
      code = isDiscount ? await createDiscountCode(db, email, prize.percent, expires) : randomCode("REGALO");
    } catch (e) {
      console.error("[ruleta] no se pudo crear el código:", e instanceof Error ? e.message : e);
      return { ok: false as const, reason: "error" as const };
    }

    const { error } = await db.from("newsletter_subscribers").insert({
      email,
      source: "ruleta",
      discount_code: code,
      prize: prize.label,
      ...(data.visitorId ? { visitor_id: data.visitorId } : {}),
    });
    if (error) {
      // Dos clics a la vez con el mismo correo: el segundo choca con el índice único.
      if ((error as { code?: string }).code === "23505") return { ok: false as const, reason: "already" as const };
      console.error("[ruleta] no se pudo guardar el suscriptor:", error.message);
      return { ok: false as const, reason: "error" as const };
    }

    // Lo que ha hecho en esta visita (antes de jugar) también queda unido a su correo.
    if (data.visitorId && data.sessionId) {
      const { error: linkErr } = await db
        .from("site_events")
        .update({ visitor_id: data.visitorId })
        .eq("session_id", data.sessionId)
        .is("visitor_id", null);
      if (linkErr) console.error("[ruleta] no se pudo unir la visita:", linkErr.message);
    }

    // Bienvenida encendida → sale el correo 1 de bienvenida (con su regalo, si le tocó).
    let welcomeSent = false;
    try {
      const flows = await import("@/lib/email-flows.server");
      if (await flows.flowEnabled("welcome")) {
        welcomeSent = await flows.sendWelcomeNow({ email, prize: prize.label, discount_code: code });
      }
    } catch (e) {
      console.error("[ruleta] bienvenida:", e instanceof Error ? e.message : e);
    }

    if (!welcomeSent) try {
      const { siteUrl } = await import("@/lib/cart-reminder.server");
      const { sendWheelPrizeEmail } = await import("@/lib/email");
      const base = siteUrl();
      await sendWheelPrizeEmail({
        to: email,
        code,
        prize: prize.label,
        isDiscount,
        expires,
        shopUrl: `${base}/fundas-sublimacion`,
        whatsappUrl: `https://wa.me/34711278306?text=${encodeURIComponent(`Hola Kasea, me ha tocado "${prize.label}" en la ruleta. Mi código es ${code}.`)}`,
        unsubscribeUrl: `${base}/novedades/baja?e=${encodeURIComponent(email)}&t=${await sign(email)}`,
      });
    } catch (e) {
      console.error("[ruleta] correo del premio:", e instanceof Error ? e.message : e);
    }

    return {
      ok: true as const,
      index,
      label: prize.label,
      code,
      isDiscount,
      expiresAt: expires.toISOString(),
    };
  });

export const unsubscribeNewsletter = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ e: z.string().email().max(200), t: z.string().max(64) }).parse(d))
  .handler(async ({ data }) => {
    const email = data.e.toLowerCase();
    if ((await sign(email)) !== data.t) return { ok: false };
    const db = await adminDb();
    await db
      .from("newsletter_subscribers")
      .update({ unsubscribed_at: new Date().toISOString() })
      .eq("email", email);
    return { ok: true };
  });

export type SubscriberRow = {
  email: string;
  createdAt: string;
  source: string;
  code: string | null;
  prize: string | null;
  codeUsed: boolean;
  /** El código de descuento caducó sin usarse. */
  codeExpired: boolean;
  unsubscribed: boolean;
  /** Pedidos válidos (no cancelados ni reembolsados). */
  orders: number;
  spentCents: number;
  lastOrderAt: string | null;
  /** Modelos de iPhone de sus pedidos. */
  models: string[];
  /** Añadió algo al carrito (desde que se apuntó). */
  addedToCart: boolean;
  /** Llegó a la pantalla de pago (o la dejó a medias en Stripe). */
  reachedPayment: boolean;
  /** Colecciones de las fundas que ha mirado. */
  viewedCollections: string[];
};

export const listSubscribersAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SubscriberRow[]> => {
    const ctx = context as unknown as { supabase: any; userId: string };
    const { data: role } = await ctx.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", ctx.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");
    const db = await adminDb();
    let subsRes = await db
      .from("newsletter_subscribers")
      .select("email, created_at, source, discount_code, prize, unsubscribed_at, visitor_id")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (subsRes.error) {
      // Por si aún no existe la columna visitor_id.
      subsRes = await db
        .from("newsletter_subscribers")
        .select("email, created_at, source, discount_code, prize, unsubscribed_at")
        .order("created_at", { ascending: false })
        .limit(5000);
    }
    if (subsRes.error) throw new Error(subsRes.error.message);
    const rows = (subsRes.data ?? []) as any[];
    if (!rows.length) return [];

    // Códigos de la ruleta: usados / caducados.
    const codes = rows.map((r) => r.discount_code).filter(Boolean);
    const used = new Set<string>();
    const expired = new Set<string>();
    if (codes.length) {
      const { data: dc } = await db.from("discount_codes").select("code, used_count, expires_at").in("code", codes);
      for (const c of (dc ?? []) as any[]) {
        if (c.used_count > 0) used.add(c.code);
        else if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) expired.add(c.code);
      }
    }

    // Pedidos por correo.
    const emails = new Set(rows.map((r) => String(r.email).toLowerCase()));
    const ordersByEmail = new Map<string, { n: number; cents: number; last: string; models: Set<string> }>();
    {
      const { data: orders } = await db
        .from("orders")
        .select("email, created_at, status, total_cents, order_items(attributes)")
        .not("email", "is", null)
        .not("status", "in", "(cancelled,refunded)")
        .order("created_at", { ascending: false })
        .limit(10000);
      for (const o of (orders ?? []) as any[]) {
        const e = String(o.email ?? "").trim().toLowerCase();
        if (!emails.has(e)) continue;
        const cur = ordersByEmail.get(e) ?? { n: 0, cents: 0, last: o.created_at, models: new Set<string>() };
        cur.n += 1;
        cur.cents += Number(o.total_cents ?? 0);
        if (o.created_at > cur.last) cur.last = o.created_at;
        for (const it of (o.order_items ?? []) as any[]) {
          const m = (Array.isArray(it.attributes) ? it.attributes : []).find((a: any) => a?.key === "Modelo")?.value;
          if (m) cur.models.add(String(m));
        }
        ordersByEmail.set(e, cur);
      }
    }

    // Pagos a medias en Stripe (tabla de "A medias").
    const abandoned = new Set<string>();
    {
      const { data: ab, error: abErr } = await db.from("abandoned_checkouts").select("email").limit(10000);
      if (!abErr) for (const a of (ab ?? []) as any[]) abandoned.add(String(a.email ?? "").trim().toLowerCase());
    }

    // Actividad en la web (solo de quien jugó a la ruleta y aceptó).
    const vids = rows.map((r) => r.visitor_id).filter(Boolean) as string[];
    const activity = new Map<string, { cart: boolean; pay: boolean; handles: Set<string> }>();
    if (vids.length) {
      const { data: ev } = await db
        .from("site_events")
        .select("visitor_id, event, product_handle")
        .in("visitor_id", vids)
        .in("event", ["view_product", "add_to_cart", "begin_checkout"])
        .limit(50000);
      for (const e of (ev ?? []) as any[]) {
        const cur = activity.get(e.visitor_id) ?? { cart: false, pay: false, handles: new Set<string>() };
        if (e.event === "add_to_cart") cur.cart = true;
        if (e.event === "begin_checkout") cur.pay = true;
        if (e.event === "view_product" && e.product_handle) cur.handles.add(e.product_handle);
        activity.set(e.visitor_id, cur);
      }
    }
    // Fundas → colecciones.
    const allHandles = [...new Set([...activity.values()].flatMap((a) => [...a.handles]))];
    const collectionsByHandle = new Map<string, string[]>();
    if (allHandles.length) {
      const { data: prods } = await db
        .from("products")
        .select("handle, product_collections(collections(title))")
        .in("handle", allHandles);
      for (const p of (prods ?? []) as any[]) {
        collectionsByHandle.set(
          p.handle,
          ((p.product_collections ?? []) as any[]).map((c) => c?.collections?.title).filter(Boolean),
        );
      }
    }

    return rows.map((r) => {
      const e = String(r.email).toLowerCase();
      const o = ordersByEmail.get(e);
      const a = r.visitor_id ? activity.get(r.visitor_id) : undefined;
      const viewed = new Set<string>();
      for (const h of a?.handles ?? []) for (const c of collectionsByHandle.get(h) ?? []) viewed.add(c);
      return {
        email: r.email as string,
        createdAt: r.created_at as string,
        source: r.source as string,
        code: (r.discount_code as string | null) ?? null,
        prize: (r.prize as string | null) ?? null,
        codeUsed: r.discount_code ? used.has(r.discount_code) : false,
        codeExpired: r.discount_code ? expired.has(r.discount_code) : false,
        unsubscribed: !!r.unsubscribed_at,
        orders: o?.n ?? 0,
        spentCents: o?.cents ?? 0,
        lastOrderAt: o?.last ?? null,
        models: o ? [...o.models] : [],
        addedToCart: !!a?.cart,
        reachedPayment: !!a?.pay || abandoned.has(e),
        viewedCollections: [...viewed].sort(),
      };
    });
  });
