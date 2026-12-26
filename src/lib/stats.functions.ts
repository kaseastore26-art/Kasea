/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Estadísticas propias (Admin → Estadísticas).
//
//   - trackSiteEvent: pública. La web apunta pasos anónimos del embudo
//     (visita, ver funda, añadir al carrito, ir a pagar). Ignora robots.
//   - getStats: solo admin. Ventas y pedidos reales (tabla orders) + embudo
//     (tabla site_events) entre dos fechas, con el periodo anterior para comparar.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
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

async function adminClient(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export const SITE_EVENTS = ["page_view", "view_product", "add_to_cart", "begin_checkout"] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];

const BOT_RE =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|meta-externalagent|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http/i;

// ---------------------------------------------------------------------------
// Pública: apuntar un paso del embudo
// ---------------------------------------------------------------------------
export const trackSiteEvent = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        sessionId: z.string().min(8).max(64),
        event: z.enum(SITE_EVENTS),
        path: z.string().max(300).optional(),
        productHandle: z.string().max(200).optional(),
        visitorId: z.string().min(8).max(64).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    try {
      let ua = "";
      try {
        ua = getRequest()?.headers.get("user-agent") ?? "";
      } catch {
        ua = "";
      }
      // Solo se descartan los robots conocidos (si no llega navegador, cuenta).
      if (ua && BOT_RE.test(ua)) return { ok: true, skipped: true };
      const db = await adminClient();
      const { error } = await db.from("site_events").insert({
        session_id: data.sessionId,
        event: data.event,
        path: data.path ?? null,
        product_handle: data.productHandle ?? null,
        ...(data.visitorId ? { visitor_id: data.visitorId } : {}),
      });
      if (error) {
        console.error("[estadisticas] no se pudo guardar:", error.message);
        return { ok: false };
      }
    } catch (e) {
      // Las estadísticas nunca deben romper la tienda.
      console.error("[estadisticas] error:", e instanceof Error ? e.message : e);
      return { ok: false };
    }
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Admin: comprobar que el contador de visitas funciona (guarda y borra una
// prueba). Devuelve el error exacto si algo falla.
// ---------------------------------------------------------------------------
export const checkStatsTracking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const db = await adminClient();
    const sid = `prueba-admin-${Date.now()}`;
    const { error: insErr } = await db
      .from("site_events")
      .insert({ session_id: sid, event: "page_view", path: "/__prueba-admin" });
    if (insErr) return { ok: false, step: "guardar", message: insErr.message };
    const { count, error: cntErr } = await db
      .from("site_events")
      .select("id", { count: "exact", head: true })
      .neq("path", "/__prueba-admin");
    await db.from("site_events").delete().eq("session_id", sid);
    if (cntErr) return { ok: false, step: "leer", message: cntErr.message };
    const { error: rpcErr } = await db.rpc("site_funnel", {
      p_from: new Date(Date.now() - 86_400_000).toISOString(),
      p_to: new Date().toISOString(),
    });
    if (rpcErr) return { ok: false, step: "resumen", message: rpcErr.message };
    return { ok: true, total: count ?? 0 };
  });

// ---------------------------------------------------------------------------
// Admin: resumen entre dos fechas
// ---------------------------------------------------------------------------
const PAID_STATUSES = ["paid", "fulfilled", "delivered"];

type Funnel = Record<SiteEvent, number>;

async function periodData(db: any, from: string, to: string) {
  // Pedidos reales (pagados / enviados / entregados).
  const { data: orders, error } = await db
    .from("orders")
    .select("id, created_at, total_cents, status")
    .in("status", PAID_STATUSES)
    // Pedidos marcados a mano para no contar (p. ej. encargos con precio especial).
    .or("exclude_from_stats.is.null,exclude_from_stats.eq.false")
    .gte("created_at", from)
    .lt("created_at", to)
    .order("created_at", { ascending: true })
    .range(0, 9999);
  if (error) throw new Error(error.message);

  // Embudo (personas distintas por paso). Si la tabla aún no existe, vacío.
  const funnel: Funnel = { page_view: 0, view_product: 0, add_to_cart: 0, begin_checkout: 0 };
  let funnelReady = true;
  const { data: rows, error: fErr } = await db.rpc("site_funnel", { p_from: from, p_to: to });
  if (fErr) funnelReady = false;
  for (const r of (rows ?? []) as Array<{ event: SiteEvent; sessions: number }>) {
    if (r.event in funnel) funnel[r.event] = Number(r.sessions) || 0;
  }

  const list = (orders ?? []) as Array<{ id: string; created_at: string; total_cents: number }>;
  const salesCents = list.reduce((n, o) => n + (o.total_cents ?? 0), 0);
  return { orders: list, salesCents, orderCount: list.length, funnel, funnelReady };
}

export const getStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ from: z.string().datetime(), to: z.string().datetime() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const db = await adminClient();

    const fromMs = Date.parse(data.from);
    const toMs = Date.parse(data.to);
    const span = Math.max(1, toMs - fromMs);
    // Periodo anterior: las mismas horas, desplazadas días enteros hacia atrás.
    // "Hoy hasta las 15:38" se compara con "ayer hasta las 15:38" (no con la
    // tarde de ayer), y "7 días" con los 7 días anteriores hasta la misma hora.
    const shift = Math.ceil(span / 86_400_000) * 86_400_000;
    const prevFrom = new Date(fromMs - shift).toISOString();
    const prevTo = new Date(toMs - shift).toISOString();

    const [cur, prev] = await Promise.all([
      periodData(db, data.from, data.to),
      periodData(db, prevFrom, prevTo),
    ]);

    // Unidades y fundas más vendidas.
    const ids = cur.orders.map((o) => o.id);
    let units = 0;
    const top = new Map<string, { title: string; units: number; cents: number }>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: items, error } = await db
        .from("order_items")
        .select("order_id, title, quantity, unit_price_cents, product_handle")
        .in("order_id", ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
      for (const it of (items ?? []) as Array<{
        title: string;
        quantity: number;
        unit_price_cents: number;
        product_handle: string | null;
      }>) {
        units += it.quantity;
        // "Kasea Cherry · 2.ª funda (−10 %)" → "Kasea Cherry"
        const title = String(it.title ?? "").split(" · ")[0].trim() || "—";
        const key = it.product_handle || title;
        const row = top.get(key) ?? { title, units: 0, cents: 0 };
        row.units += it.quantity;
        row.cents += it.quantity * it.unit_price_cents;
        top.set(key, row);
      }
    }

    // Ventas y pedidos por día (hora de Madrid).
    const dayKey = (iso: string) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(iso));
    const daily = new Map<string, { salesCents: number; orders: number; visits: number }>();
    for (let t = fromMs; t < toMs; t += 86_400_000) {
      daily.set(dayKey(new Date(t).toISOString()), { salesCents: 0, orders: 0, visits: 0 });
    }
    for (const o of cur.orders) {
      const k = dayKey(o.created_at);
      const d = daily.get(k) ?? { salesCents: 0, orders: 0, visits: 0 };
      d.salesCents += o.total_cents ?? 0;
      d.orders += 1;
      daily.set(k, d);
    }
    const { data: visitRows } = await db.rpc("site_daily_sessions", { p_from: data.from, p_to: data.to });
    for (const r of (visitRows ?? []) as Array<{ day: string; sessions: number }>) {
      const k = String(r.day).slice(0, 10);
      const d = daily.get(k) ?? { salesCents: 0, orders: 0, visits: 0 };
      d.visits = Number(r.sessions) || 0;
      daily.set(k, d);
    }

    return {
      current: {
        salesCents: cur.salesCents,
        orders: cur.orderCount,
        units,
        funnel: cur.funnel,
      },
      previous: {
        salesCents: prev.salesCents,
        orders: prev.orderCount,
        funnel: prev.funnel,
      },
      funnelReady: cur.funnelReady,
      daily: [...daily.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, v]) => ({ day, ...v })),
      top: [...top.values()].sort((a, b) => b.units - a.units || b.cents - a.cents).slice(0, 8),
    };
  });
