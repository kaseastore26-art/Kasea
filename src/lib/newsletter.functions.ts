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
    });
    if (error) {
      // Dos clics a la vez con el mismo correo: el segundo choca con el índice único.
      if ((error as { code?: string }).code === "23505") return { ok: false as const, reason: "already" as const };
      console.error("[ruleta] no se pudo guardar el suscriptor:", error.message);
      return { ok: false as const, reason: "error" as const };
    }

    try {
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

export const listSubscribersAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as { supabase: any; userId: string };
    const { data: role } = await ctx.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", ctx.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");
    const db = await adminDb();
    const { data, error } = await db
      .from("newsletter_subscribers")
      .select("email, created_at, source, discount_code, prize, unsubscribed_at")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const codes = rows.map((r) => r.discount_code).filter(Boolean);
    const used = new Set<string>();
    if (codes.length) {
      const { data: dc } = await db.from("discount_codes").select("code, used_count").in("code", codes);
      for (const c of (dc ?? []) as any[]) if (c.used_count > 0) used.add(c.code);
    }
    return rows.map((r) => ({
      email: r.email as string,
      createdAt: r.created_at as string,
      source: r.source as string,
      code: (r.discount_code as string | null) ?? null,
      prize: (r.prize as string | null) ?? null,
      codeUsed: r.discount_code ? used.has(r.discount_code) : false,
      unsubscribed: !!r.unsubscribed_at,
    }));
  });
