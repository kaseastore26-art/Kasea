/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Datos REALES para la ficha de cada funda:
//   viewingNow   personas distintas que han abierto esta funda en los últimos 15 min
//   viewedToday  personas distintas que la han abierto hoy (hora de Madrid)
//   viewedWeek   personas distintas que la han abierto en los últimos 7 días
//   sold24h      unidades vendidas en las últimas 24 h (pedidos pagados)
//   soldWeek     unidades vendidas en los últimos 7 días
// Sale de las estadísticas propias (site_events) y de los pedidos. Nada inventado.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export interface SocialProof {
  viewingNow: number;
  viewedToday: number;
  viewedWeek: number;
  sold24h: number;
  soldWeek: number;
}

const EMPTY: SocialProof = { viewingNow: 0, viewedToday: 0, viewedWeek: 0, sold24h: 0, soldWeek: 0 };
const cache = new Map<string, { at: number; data: SocialProof }>();

/** Medianoche de hoy en Madrid, como instante UTC. */
function madridMidnightIso(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const madridAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  const offset = madridAsUtc - Math.floor(now.getTime() / 60_000) * 60_000;
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")) - offset).toISOString();
}

async function distinctSessions(db: any, handle: string, sinceIso: string): Promise<number> {
  const { data, error } = await db
    .from("site_events")
    .select("session_id")
    .eq("event", "view_product")
    .eq("product_handle", handle)
    .gte("created_at", sinceIso)
    .limit(5000);
  if (error) return 0;
  return new Set(((data ?? []) as any[]).map((r) => r.session_id)).size;
}

async function unitsSold(db: any, handle: string, sinceIso: string): Promise<number> {
  const { data, error } = await db
    .from("order_items")
    .select("quantity, unit_price_cents, orders!inner(status, created_at)")
    .eq("product_handle", handle)
    .in("orders.status", ["paid", "fulfilled", "delivered"])
    .gte("orders.created_at", sinceIso)
    .limit(2000);
  if (error) return 0;
  return ((data ?? []) as any[])
    .filter((r) => (r.unit_price_cents ?? 0) > 0) // los regalos no cuentan
    .reduce((s, r) => s + (Number(r.quantity) || 0), 0);
}

export const getProductSocialProof = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ handle: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }): Promise<SocialProof> => {
    const hit = cache.get(data.handle);
    if (hit && Date.now() - hit.at < 60_000) return hit.data;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const now = Date.now();
      const [viewingNow, viewedToday, viewedWeek, sold24h, soldWeek] = await Promise.all([
        distinctSessions(db, data.handle, new Date(now - 15 * 60_000).toISOString()),
        distinctSessions(db, data.handle, madridMidnightIso()),
        distinctSessions(db, data.handle, new Date(now - 7 * 86_400_000).toISOString()),
        unitsSold(db, data.handle, new Date(now - 86_400_000).toISOString()),
        unitsSold(db, data.handle, new Date(now - 7 * 86_400_000).toISOString()),
      ]);
      const result = { viewingNow, viewedToday, viewedWeek, sold24h, soldWeek };
      cache.set(data.handle, { at: now, data: result });
      if (cache.size > 500) cache.clear();
      return result;
    } catch {
      return EMPTY;
    }
  });
