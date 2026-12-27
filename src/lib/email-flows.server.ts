/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// CORREOS AUTOMÁTICOS (solo servidor)
//
//   BIENVENIDA (7): al jugar a la ruleta. Correo 1 al momento; del 2 al 7, un
//                   día cada uno a las 19:00 (hora de Madrid). Si compra, para.
//   DESPUÉS DE COMPRAR (6): días 1, 3, 7, 21, 28 y 35 tras el pedido, a las
//                   19:00. El del día 21 lleva un código personal del 10 %.
//   CARRITO (3):    a las 2 h, 24 h y 48 h de dejar el carrito (el 3.º con un
//                   código del 5 %). Antes de CADA correo se comprueba que no
//                   haya comprado ni se haya dado de baja.
//
// Reglas comunes: nunca dos correos del mismo tipo repetidos (tabla
// email_flow_sends), si ese día ya recibió uno de carrito la bienvenida espera
// al día siguiente, y un tope diario para no pasar el límite de Resend.
// Los textos son los del documento de Kasea (sin SMS).
// ============================================================================
import { isCaseProduct } from "@/lib/pricing";
import { COMBO_HANDLES } from "@/lib/combos";

export type Flow = "welcome" | "cart" | "post";

const TZ = "Europe/Madrid";
const WELCOME_HOUR = 19;
const DAILY_CAP = Number(process.env.EMAIL_FLOWS_DAILY_CAP || 80);
const CART_DELAYS_H = [2, 24, 48];
const CART_CODE_PERCENT = 5;
const CART_CODE_HOURS = 48;
const POST_DAYS = [1, 3, 7, 21, 28, 35];
const POST_CODE_PERCENT = 10;
const POST_CODE_DAYS = 10;
const WHATSAPP = "34711278306";

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export function siteUrl(): string {
  return (process.env.SITE_URL || "https://kasea.es").replace(/\/$/, "");
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const enc = new TextEncoder();

async function hmacHex(prefix: string, value: string): Promise<string> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || "";
  const key = await crypto.subtle.importKey("raw", enc.encode(`${prefix}:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/** Enlace de baja de novedades (mismo formato que la ruleta). */
async function newsletterUnsubUrl(email: string) {
  return `${siteUrl()}/novedades/baja?e=${encodeURIComponent(email)}&t=k${await hmacHex("kasea-news", email)}`;
}
/** Enlace de baja de avisos de pedido a medias (gente que no está suscrita). */
async function cartUnsubUrl(email: string) {
  return `${siteUrl()}/recuperar/baja?e=${encodeURIComponent(email)}&k=${await hmacHex("kasea-reminder", email)}`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function euros(cents: number): string {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function madridParts(d: Date): { date: string; hour: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) };
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function utm(url: string, campaign: string, content: string): string {
  const u = url.startsWith("http") ? url : `${siteUrl()}${url}`;
  const sep = u.includes("?") ? "&" : "?";
  const [base, hash] = u.split("#");
  return `${base}${sep}utm_source=kasea&utm_medium=email&utm_campaign=${campaign}&utm_content=${content}${hash ? `#${hash}` : ""}`;
}

function abs(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("http") ? url : `${siteUrl()}${url.startsWith("/") ? "" : "/"}${url}`;
}

function randomCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return `${prefix}-${[...a].map((n) => chars[n % chars.length]).join("")}`;
}

// ---------------------------------------------------------------------------
// Datos para los bloques dinámicos
// ---------------------------------------------------------------------------
type ProductCard = { title: string; url: string; image: string | null; priceCents: number };
type ReviewCard = { name: string; rating: number; body: string; product: string | null };

async function bestSellers(n: number, excludeHandles: string[] = []): Promise<ProductCard[]> {
  const d = await db();
  const [prodRes, rankRes] = await Promise.all([
    d
      .from("products")
      .select("id, handle, title, tags, product_variants(price_cents, stock, position), product_images(url, position)")
      .eq("status", "active")
      .eq("is_custom", false)
      .order("position", { ascending: true }),
    d.rpc("product_sales_ranking"),
  ]);
  const units = new Map<string, number>(((rankRes.data ?? []) as any[]).map((r) => [r.product_id, Number(r.units)]));
  return ((prodRes.data ?? []) as any[])
    .filter((p) => !COMBO_HANDLES.includes(p.handle) && isCaseProduct(p.tags) && !excludeHandles.includes(p.handle))
    .map((p, pos) => {
      const v = [...(p.product_variants ?? [])].sort((a: any, b: any) => a.position - b.position).find((x: any) => x.stock > 0);
      const img = [...(p.product_images ?? [])].sort((a: any, b: any) => a.position - b.position)[0]?.url ?? null;
      return v ? { title: p.title, url: `/product/${p.handle}`, image: abs(img), priceCents: v.price_cents, u: units.get(p.id) ?? 0, pos } : null;
    })
    .filter(Boolean)
    .sort((a: any, b: any) => b.u - a.u || a.pos - b.pos)
    .slice(0, n)
    .map((p: any) => ({ title: p.title, url: p.url, image: p.image, priceCents: p.priceCents }));
}

async function topReviews(n: number): Promise<ReviewCard[]> {
  const d = await db();
  const { data } = await d
    .from("reviews")
    .select("author_name, rating, body, product_title")
    .eq("status", "published")
    .gte("rating", 4)
    .order("rating", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(20);
  return ((data ?? []) as any[])
    .filter((r) => String(r.body ?? "").trim().length >= 15)
    .slice(0, n)
    .map((r) => {
      const parts = String(r.author_name ?? "").trim().split(/\s+/);
      const name = parts[0] ? `${parts[0]}${parts[1] ? ` ${parts[1][0]}.` : ""}` : "Cliente";
      const body = String(r.body).trim();
      return { name, rating: Number(r.rating), body: body.length > 220 ? `${body.slice(0, 217)}…` : body, product: r.product_title ?? null };
    });
}

// ---------------------------------------------------------------------------
// Plantilla (estética de tienda premium: fotos grandes, poco texto)
//
// Cada correo = foto grande arriba + antetítulo dorado + titular emocional +
// una o dos frases + botón negro, y debajo bloques visuales (productos,
// ventajas con iconos, ofertas en negro, pasos, galería, opiniones…).
// Las fotos están en /public/email (ligeras, pensadas para correo).
// ---------------------------------------------------------------------------
type Block =
  | { t: "p"; text: string }
  | { t: "products"; n: number; title?: string; eyebrow?: string }
  | { t: "reviews"; n: number; title?: string }
  | { t: "image"; src: string; alt: string }
  | { t: "icons"; items?: Array<[icon: string, label: string]> }
  | { t: "offer"; eyebrow: string; big: string; text: string; note?: string }
  | { t: "steps"; title?: string; items: Array<[title: string, text: string]> }
  | { t: "split"; src: string; alt: string; eyebrow: string; title: string; text: string; link: { label: string; url: string } }
  | { t: "gallery"; images: Array<[src: string, alt: string]>; caption?: string }
  | { t: "faq"; items: Array<[q: string, a: string]> }
  | { t: "rule" }
  | { t: "cart"; title?: string }
  | { t: "code" }
  | { t: "gift" };

type EmailDef = {
  flow: Flow;
  step: number;
  name: string;
  subject: string;
  preheader: string;
  /** Foto grande de arriba. "auto" = tres fundas que están ahora a la venta. */
  hero?: { src: string; alt: string } | "auto";
  /** Antetítulo dorado en mayúsculas. */
  eyebrow: string;
  /** Titular. Puede llevar {nombre}. */
  heading: string;
  /** Una o dos frases cortas bajo el titular. */
  intro?: string;
  blocks: Block[];
  cta: { label: string; url: string };
  cta2?: { label: string; url: string };
};

export type RenderCtx = {
  email: string;
  firstName: string | null;
  unsubscribeUrl: string;
  /** Bienvenida: premio de regalo de la ruleta (si le tocó). */
  gift?: { label: string; code: string; until: string } | null;
  /** Carrito */
  cartItems?: Array<{ title: string; quantity: number; unit_price_cents: number; imageUrl?: string | null; model?: string | null; url?: string | null }>;
  cartUrl?: string;
  cartCode?: { code: string; until: string; percent?: number } | null;
  /** Fundas que no hay que recomendar (las que ya compró). */
  excludeHandles?: string[];
};

const F_SANS = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const F_SERIF = "Georgia,'Times New Roman',serif";
const C = {
  bg: "#efe8dd",
  card: "#fbf7f1",
  sand: "#f3ece2",
  ink: "#111111",
  text: "#3a332d",
  muted: "#8a7f73",
  line: "#e4d9c8",
  gold: "#b8975a",
  ivory: "#fbf7f1",
};
const PAD = "32px";

/** Ventajas por defecto (fila de iconos). */
const ICONS_STD: Array<[string, string]> = [
  ["truck", "Envío gratis"],
  ["clock", "24/48 h"],
  ["pin", "Hecho en Valencia"],
  ["lock", "Pago seguro"],
];

function campaignOf(flow: Flow): string {
  return flow === "welcome" ? "welcome" : flow === "post" ? "postcompra" : "carrito";
}

function eyebrowHtml(text: string, align = "center"): string {
  return `<p style="margin:0 0 12px;font-family:${F_SANS};font-size:11px;letter-spacing:4px;text-transform:uppercase;color:${C.gold};text-align:${align};">${text}</p>`;
}

function titleHtml(text: string, size = 26, align = "center", color = C.ink): string {
  return `<p style="margin:0 0 12px;font-family:${F_SERIF};font-size:${size}px;line-height:1.2;font-weight:normal;color:${color};text-align:${align};">${text}</p>`;
}

function goldRule(): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:30px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="48" style="width:48px;height:1px;line-height:1px;font-size:1px;background:${C.gold};">&nbsp;</td></tr></table></td></tr></table>`;
}

function button(label: string, href: string, dark = true): string {
  const bg = dark ? "#000000" : C.ivory;
  const fg = dark ? C.ivory : "#000000";
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:22px auto 6px;"><tr><td align="center" bgcolor="${bg}" style="background:${bg};">
<a href="${esc(href)}" style="display:inline-block;min-width:220px;padding:17px 34px;font-family:${F_SANS};font-size:12px;font-weight:bold;letter-spacing:3px;color:${fg};text-decoration:none;text-transform:uppercase;text-align:center;">${esc(label)}</a></td></tr></table>`;
}

function section(inner: string, bg = C.card, pad = `0 ${PAD}`): string {
  return `<tr><td style="background:${bg};padding:${pad};">${inner}</td></tr>`;
}

function productGrid(list: ProductCard[], campaign: string, content: string): string {
  if (!list.length) return "";
  const cells = list.map(
    (p) => `<td width="50%" valign="top" class="pcell" style="padding:0 7px 22px;">
<a href="${esc(utm(p.url, campaign, content))}" style="text-decoration:none;color:${C.ink};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" height="236" style="background:#ffffff;padding:18px 10px;height:200px;">
${p.image ? `<img src="${esc(p.image)}" alt="${esc(`Funda Kasea ${p.title} para iPhone`)}" height="200" style="display:block;margin:0 auto;height:200px;width:auto;max-width:100%;border:0;">` : ""}
</td></tr></table>
<p style="margin:12px 0 3px;font-family:${F_SERIF};font-size:16px;color:${C.ink};">${esc(p.title)}</p>
<p style="margin:0 0 6px;font-family:${F_SANS};font-size:13px;color:${C.muted};">${euros(p.priceCents)}</p>
<p style="margin:0;font-family:${F_SANS};font-size:10px;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:underline;">Ver funda</p></a></td>`,
  );
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td width="50%"></td>'}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -7px;width:calc(100% + 14px);">${rows.join("")}</table>`;
}

function stars(n: number): string {
  return `<span style="color:${C.gold};font-size:15px;letter-spacing:3px;">${"★".repeat(n)}${"☆".repeat(5 - n)}</span>`;
}

function iconsRow(items: Array<[string, string]>): string {
  const site = siteUrl();
  const w = Math.floor(100 / items.length);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${items
    .map(
      ([icon, label]) => `<td width="${w}%" align="center" valign="top" style="padding:0 4px;">
<img src="${site}/email/icon-${icon}.png" alt="" width="30" height="30" style="display:block;width:30px;height:30px;border:0;margin:0 auto 10px;">
<p style="margin:0;font-family:${F_SANS};font-size:10px;line-height:1.4;letter-spacing:1.5px;text-transform:uppercase;color:${C.ink};">${esc(label)}</p></td>`,
    )
    .join("")}</tr></table>`;
}

/** Devuelve filas <tr> completas (cada bloque decide su fondo). */
async function renderBlocks(def: EmailDef, ctx: RenderCtx): Promise<string> {
  const campaign = campaignOf(def.flow);
  const site = siteUrl();
  const out: string[] = [];
  for (const b of def.blocks) {
    switch (b.t) {
      case "p":
        out.push(section(`<p style="margin:0 0 14px;font-family:${F_SANS};font-size:15px;line-height:1.7;color:${C.text};text-align:center;">${b.text}</p>`));
        break;
      case "rule":
        out.push(section(goldRule()));
        break;
      case "image":
        out.push(`<tr><td style="background:${C.card};padding:10px 0;"><img src="${esc(abs(b.src)!)}" alt="${esc(b.alt)}" width="600" style="display:block;width:100%;height:auto;border:0;"></td></tr>`);
        break;
      case "icons":
        out.push(section(iconsRow(b.items ?? ICONS_STD), C.sand, `28px ${PAD}`));
        break;
      case "offer":
        out.push(
          section(
            `${eyebrowHtml(esc(b.eyebrow))}
<p style="margin:0 0 10px;font-family:${F_SERIF};font-size:44px;line-height:1.1;color:${C.ivory};text-align:center;">${b.big}</p>
<p style="margin:0;font-family:${F_SANS};font-size:14px;line-height:1.6;color:#d9cfc1;text-align:center;">${b.text}</p>
${b.note ? `<p style="margin:12px 0 0;font-family:${F_SANS};font-size:11px;letter-spacing:1px;color:${C.gold};text-align:center;">${b.note}</p>` : ""}`,
            "#111111",
            `38px ${PAD}`,
          ),
        );
        break;
      case "steps": {
        const cols = b.items.length === 4 ? 2 : b.items.length;
        const w = Math.floor(100 / cols);
        const cells = b.items.map(
          ([title, text], i) => `<td width="${w}%" valign="top" class="stack" style="padding:0 10px 22px;text-align:center;">
<p style="margin:0 0 8px;font-family:${F_SERIF};font-size:28px;color:${C.gold};">${String(i + 1).padStart(2, "0")}</p>
<p style="margin:0 0 6px;font-family:${F_SANS};font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.ink};">${esc(title)}</p>
<p style="margin:0;font-family:${F_SANS};font-size:13px;line-height:1.55;color:${C.muted};">${esc(text)}</p></td>`,
        );
        const rows: string[] = [];
        for (let i = 0; i < cells.length; i += cols) rows.push(`<tr>${cells.slice(i, i + cols).join("")}</tr>`);
        out.push(
          section(
            `${b.title ? titleHtml(esc(b.title), 24) : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;">${rows.join("")}</table>`,
            C.card,
            `8px ${PAD} 10px`,
          ),
        );
        break;
      }
      case "split":
        out.push(
          `<tr><td style="background:${C.sand};padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" valign="middle" class="stack" style="padding:0;"><img src="${esc(abs(b.src)!)}" alt="${esc(b.alt)}" width="300" style="display:block;width:100%;height:auto;border:0;"></td>
<td width="50%" valign="middle" class="stack" style="padding:28px 26px;">
${eyebrowHtml(esc(b.eyebrow), "left")}${titleHtml(esc(b.title), 24, "left")}
<p style="margin:0 0 18px;font-family:${F_SANS};font-size:14px;line-height:1.6;color:${C.text};">${esc(b.text)}</p>
<a href="${esc(utm(b.link.url, campaign, `e${def.step}_bloque`))}" style="font-family:${F_SANS};font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:none;border-bottom:1px solid ${C.ink};padding-bottom:3px;">${esc(b.link.label)} →</a>
</td></tr></table></td></tr>`,
        );
        break;
      case "gallery": {
        const w = Math.floor(100 / b.images.length);
        out.push(
          section(
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${b.images
              .map(
                ([src, alt]) => `<td width="${w}%" style="padding:0 4px;"><img src="${esc(abs(src)!)}" alt="${esc(alt)}" width="176" style="display:block;width:100%;height:auto;border:0;"></td>`,
              )
              .join("")}</tr></table>${b.caption ? `<p style="margin:14px 0 0;font-family:${F_SERIF};font-size:15px;font-style:italic;color:${C.muted};text-align:center;">${esc(b.caption)}</p>` : ""}`,
            C.card,
            `6px 28px 10px`,
          ),
        );
        break;
      }
      case "faq":
        out.push(
          section(
            b.items
              .map(
                ([q, a], i) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${i ? `border-top:1px solid ${C.line};` : ""}"><tr><td style="padding:16px 0;">
<p style="margin:0 0 5px;font-family:${F_SERIF};font-size:17px;color:${C.ink};">${esc(q)}</p>
<p style="margin:0;font-family:${F_SANS};font-size:14px;line-height:1.6;color:${C.text};">${a}</p></td></tr></table>`,
              )
              .join(""),
            C.card,
            `4px ${PAD} 6px`,
          ),
        );
        break;
      case "products": {
        const list = await bestSellers(b.n, ctx.excludeHandles ?? []);
        if (list.length)
          out.push(
            section(
              `${eyebrowHtml(esc(b.eyebrow ?? "La colección"))}${titleHtml(esc(b.title ?? "Las más deseadas"), 26)}<div style="height:14px;line-height:14px;">&nbsp;</div>${productGrid(list, campaign, `e${def.step}_productos`)}`,
              C.card,
              `36px ${PAD} 14px`,
            ),
          );
        break;
      }
      case "reviews": {
        const list = await topReviews(b.n);
        if (list.length)
          out.push(
            section(
              `${eyebrowHtml("Opiniones reales")}${b.title ? titleHtml(esc(b.title), 24) : ""}${list
                .map(
                  (r, i) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${i ? `border-top:1px solid ${C.line};` : ""}"><tr><td align="center" style="padding:20px 10px;">
<p style="margin:0 0 10px;">${stars(r.rating)}</p>
<p style="margin:0 0 10px;font-family:${F_SERIF};font-size:18px;line-height:1.5;color:${C.ink};font-style:italic;">“${esc(r.body)}”</p>
<p style="margin:0;font-family:${F_SANS};font-size:10px;letter-spacing:2px;text-transform:uppercase;color:${C.muted};">${esc(r.name)} · Compra verificada${r.product ? ` · ${esc(r.product)}` : ""}</p></td></tr></table>`,
                )
                .join("")}`,
              C.sand,
              `34px ${PAD} 18px`,
            ),
          );
        break;
      }
      case "cart": {
        const items = ctx.cartItems ?? [];
        if (items.length)
          out.push(
            section(
              `${b.title ? eyebrowHtml(esc(b.title)) : ""}${items
                .map(
                  (it) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#ffffff;"><tr>
<td width="130" valign="middle" style="padding:12px;">${
                    it.imageUrl
                      ? `<a href="${esc(utm(it.url || ctx.cartUrl || "/", campaign, `e${def.step}_producto`))}"><img src="${esc(abs(it.imageUrl)!)}" alt="${esc(`Funda Kasea ${it.title}`)}" width="106" style="display:block;width:106px;height:auto;border:0;"></a>`
                      : ""
                  }</td>
<td valign="middle" style="padding:12px 16px 12px 4px;">
<p style="margin:0 0 6px;font-family:${F_SERIF};font-size:19px;color:${C.ink};">${esc(it.title)}</p>
${it.model ? `<p style="margin:0 0 6px;font-family:${F_SANS};font-size:12px;letter-spacing:1px;color:${C.muted};">${esc(it.model)}</p>` : ""}
<p style="margin:0;font-family:${F_SANS};font-size:15px;color:${C.ink};">${it.quantity > 1 ? `${it.quantity} × ` : ""}${euros(it.unit_price_cents)}</p></td></tr></table>`,
                )
                .join("")}`,
              C.sand,
              `26px ${PAD} 14px`,
            ),
          );
        break;
      }
      case "code":
        if (ctx.cartCode)
          out.push(
            section(
              `${eyebrowHtml(`Tu ${ctx.cartCode.percent ?? CART_CODE_PERCENT}&nbsp;% de descuento`)}
<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:4px auto 14px;"><tr><td style="border:1px dashed ${C.gold};padding:14px 26px;">
<p style="margin:0;font-family:'Courier New',monospace;font-size:24px;letter-spacing:4px;font-weight:bold;color:${C.ivory};">${esc(ctx.cartCode.code)}</p></td></tr></table>
<p style="margin:0;font-family:${F_SANS};font-size:12px;line-height:1.6;color:#d9cfc1;text-align:center;">Se aplica solo al pulsar el botón. Válido hasta el ${esc(ctx.cartCode.until)}, para un pedido.</p>`,
              "#111111",
              `34px ${PAD}`,
            ),
          );
        break;
      case "gift":
        if (ctx.gift)
          out.push(
            section(
              `${eyebrowHtml("Tu premio de la ruleta")}
<p style="margin:0 0 14px;font-family:${F_SERIF};font-size:28px;line-height:1.2;color:${C.ivory};text-align:center;">${esc(ctx.gift.label)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 14px;"><tr><td style="border:1px dashed ${C.gold};padding:12px 24px;">
<p style="margin:0;font-family:'Courier New',monospace;font-size:22px;letter-spacing:4px;font-weight:bold;color:${C.ivory};">${esc(ctx.gift.code)}</p></td></tr></table>
<p style="margin:0 0 18px;font-family:${F_SANS};font-size:13px;line-height:1.6;color:#d9cfc1;text-align:center;">Haz tu pedido y escríbenos por WhatsApp con este código: lo añadimos en el mismo paquete. Válido hasta el ${esc(ctx.gift.until)}.</p>
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td bgcolor="#25D366" style="background:#25D366;"><a href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hola, me ha tocado ${ctx.gift.label} en la ruleta. Mi código es ${ctx.gift.code}`)}" style="display:inline-block;padding:13px 24px;font-family:${F_SANS};font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#ffffff;text-decoration:none;">Pedir mi regalo por WhatsApp</a></td></tr></table>`,
              "#111111",
              `34px ${PAD}`,
            ),
          );
        break;
    }
  }
  void site;
  return out.join("\n");
}

export async function renderEmail(def: EmailDef, ctx: RenderCtx): Promise<{ subject: string; html: string }> {
  const site = siteUrl();
  const campaign = campaignOf(def.flow);
  const name = ctx.firstName ? esc(ctx.firstName) : "";
  const subject = (ctx.firstName ? def.subject.replace("{nombre}", ctx.firstName) : def.subject.replace(/,?\s*\{nombre\}/, "")).trim();
  const heading = name ? def.heading.replace("{nombre}", name) : def.heading.replace(/,?\s*\{nombre\}/, "");
  const ctaUrl = def.cta.url === "{cart}" ? ctx.cartUrl || "/fundas-sublimacion" : def.cta.url;
  const nav = [
    ["Fundas", "/fundas-sublimacion"],
    ["Personalizadas", "/fundas-personalizadas"],
    ["Accesorios", "/accesorios"],
  ]
    .map(
      ([l, u]) => `<a href="${esc(utm(u, campaign, `e${def.step}_menu`))}" style="font-family:${F_SANS};font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:${C.ink};text-decoration:none;padding:0 10px;">${l}</a>`,
    )
    .join(`<span style="color:${C.gold};font-size:10px;">·</span>`);

  const top = `<tr><td align="center" style="background:#111111;padding:10px 16px;font-family:${F_SANS};font-size:10px;letter-spacing:3px;text-transform:uppercase;color:${C.ivory};">Envío gratis con tu funda <span style="color:${C.gold};">·</span> 24/48 h</td></tr>
<tr><td align="center" style="background:${C.card};padding:26px 0 14px;"><a href="${esc(utm("/", campaign, `e${def.step}_logo`))}"><img src="${site}/brand/kasea-logo-email.png" alt="Kasea" width="132" style="display:block;width:132px;height:auto;border:0;"></a></td></tr>
<tr><td align="center" style="background:${C.card};padding:0 10px 20px;">${nav}</td></tr>`;

  let hero = "";
  if (def.hero === "auto") {
    // Escaparate con tres fundas que están ahora a la venta (siempre actuales).
    const trio = (await bestSellers(3, ctx.excludeHandles ?? [])).filter((p) => p.image);
    if (trio.length === 3)
      hero = `<tr><td style="background:${C.sand};padding:26px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${trio
        .map(
          (p) => `<td width="33%" style="padding:0 6px;"><a href="${esc(utm(p.url, campaign, `e${def.step}_foto`))}"><img src="${esc(p.image!)}" alt="${esc(`Funda Kasea ${p.title}`)}" width="176" style="display:block;width:100%;height:auto;border:0;background:#ffffff;"></a></td>`,
        )
        .join("")}</tr></table></td></tr>`;
  } else if (def.hero) {
    hero = `<tr><td style="background:${C.card};padding:0;"><a href="${esc(utm(ctaUrl, campaign, `e${def.step}_foto`))}"><img src="${esc(abs(def.hero.src)!)}" alt="${esc(def.hero.alt)}" width="600" style="display:block;width:100%;height:auto;border:0;"></a></td></tr>`;
  }

  const intro = `<tr><td align="center" class="px" style="background:${C.card};padding:38px 44px 34px;">
${eyebrowHtml(esc(def.eyebrow))}
<h1 style="margin:0 0 14px;font-family:${F_SERIF};font-size:34px;line-height:1.15;font-weight:normal;color:${C.ink};text-align:center;">${heading}</h1>
${def.intro ? `<p style="margin:0 auto;max-width:430px;font-family:${F_SANS};font-size:15px;line-height:1.65;color:${C.text};text-align:center;">${def.intro}</p>` : ""}
${button(def.cta.label, utm(ctaUrl, campaign, `e${def.step}_cta_principal`))}
</td></tr>`;

  const body = await renderBlocks(def, ctx);
  // Botón grande al final solo si el correo es largo (si no, quedaría repetido).
  const longBody = def.blocks.some((x) => ["products", "reviews", "steps", "faq", "split"].includes(x.t));

  const closing = `<tr><td align="center" style="background:${C.card};padding:30px ${PAD} 40px;">
${goldRule().replace("padding:30px 0;", "padding:0 0 26px;")}
${longBody ? button(def.cta.label, utm(ctaUrl, campaign, `e${def.step}_cta_final`)) : ""}
${def.cta2 ? `<p style="margin:16px 0 0;text-align:center;"><a href="${esc(utm(def.cta2.url, campaign, `e${def.step}_cta_secundario`))}" style="font-family:${F_SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:none;border-bottom:1px solid ${C.ink};padding-bottom:3px;">${esc(def.cta2.label)}</a></p>` : ""}
</td></tr>`;

  const why =
    def.flow === "welcome"
      ? "Recibes este correo porque te apuntaste en kasea.es."
      : def.flow === "post"
        ? "Recibes este correo porque compraste en kasea.es."
        : "Recibes este correo porque dejaste un pedido a medias en kasea.es.";

  const footer = `<tr><td align="center" style="background:${C.sand};padding:30px ${PAD} 34px;">
<img src="${site}/brand/kasea-logo-email.png" alt="Kasea" width="84" style="display:block;width:84px;height:auto;border:0;margin:0 auto 10px;opacity:0.8;">
<p style="margin:0 0 16px;font-family:${F_SANS};font-size:10px;letter-spacing:4px;text-transform:uppercase;color:${C.gold};">Estilo que te protege</p>
<p style="margin:0 0 18px;">
<a href="https://www.instagram.com/kasea.store/" style="font-family:${F_SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:none;padding:0 8px;">Instagram</a>
<span style="color:${C.gold};">·</span>
<a href="https://wa.me/${WHATSAPP}" style="font-family:${F_SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:none;padding:0 8px;">WhatsApp</a>
<span style="color:${C.gold};">·</span>
<a href="${esc(utm("/", campaign, `e${def.step}_pie`))}" style="font-family:${F_SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${C.ink};text-decoration:none;padding:0 8px;">kasea.es</a></p>
<p style="margin:0 0 10px;font-family:${F_SANS};font-size:11px;line-height:1.7;color:${C.muted};">Envío gratis en pedidos con funda a la península (Baleares: ${euros(BALEARES_CENTS)}).<br>
Devoluciones en 14 días desde la entrega. Las fundas personalizadas se fabrican a tu medida y no admiten desistimiento, salvo defecto. <a href="${site}/terminos" style="color:${C.muted};">Condiciones</a></p>
<p style="margin:0;font-family:${F_SANS};font-size:11px;line-height:1.7;color:${C.muted};">Kasea Store · Burjassot (Valencia)<br>${why} <a href="${esc(ctx.unsubscribeUrl)}" style="color:${C.muted};">Darme de baja</a></p>
</td></tr>`;

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title>
<style>
@media (max-width:520px){
  .stack{display:block!important;width:100%!important;box-sizing:border-box;}
  .px{padding-left:24px!important;padding-right:24px!important;}
  h1{font-size:29px!important;}
}
</style></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(def.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:18px 0;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};">
${top}
${hero}
${intro}
${body}
${closing}
${footer}
</table></td></tr></table></body></html>`;
  return { subject, html };
}

// ---------------------------------------------------------------------------
// Los 16 correos
// ---------------------------------------------------------------------------
const BALEARES_CENTS = 1799;

export const EMAILS: EmailDef[] = [
  // ---------------- BIENVENIDA ----------------
  {
    flow: "welcome",
    step: 1,
    name: "Bienvenida a Kasea",
    subject: "Tu próximo diseño favorito está aquí",
    preheader: "Fundas con diseños propios, hechas en Valencia.",
    hero: { src: "/email/hero-bienvenida.jpg", alt: "Colección de fundas Kasea con estilo cálido" },
    eyebrow: "Bienvenida a Kasea",
    heading: "Tu móvil también es parte de tu estilo",
    intro: "Diseños propios, estampados en nuestro taller de Valencia, para quien no se conforma con una funda cualquiera.",
    blocks: [
      { t: "gift" },
      { t: "icons" },
      { t: "products", n: 4, eyebrow: "Para empezar", title: "Las más deseadas" },
      {
        t: "split",
        src: "/email/split-personalizada.jpg",
        alt: "Chica con su perro y una funda personalizada con su foto",
        eyebrow: "Personalizadas",
        title: "Hazla solo tuya",
        text: "Tu foto, tu frase o tu idea, convertida en una funda única.",
        link: { label: "Crear la mía", url: "/personalizar" },
      },
    ],
    cta: { label: "Descubrir la colección", url: "/fundas-sublimacion" },
    cta2: { label: "Ver personalizadas", url: "/fundas-personalizadas" },
  },
  {
    flow: "welcome",
    step: 2,
    name: "Detrás de cada diseño hay una idea",
    subject: "Así nace el estilo Kasea",
    preheader: "Diseños propios creados en España.",
    hero: { src: "/email/hero-estilo.jpg", alt: "Dos amigas con fundas Kasea de lunares" },
    eyebrow: "El estilo Kasea",
    heading: "Diseñadas para que te enamores",
    intro: "Cada estampado nace en nuestro taller. No queremos que elijas una funda porque la necesitas, sino porque te encanta.",
    blocks: [
      {
        t: "gallery",
        images: [
          ["/email/galeria-1.jpg", "Funda Kasea de cerezas"],
          ["/email/galeria-2.jpg", "Funda Kasea de lazos rojos"],
          ["/email/galeria-3.jpg", "Funda Kasea de rombos"],
        ],
        caption: "Pequeños detalles que cambian un día cualquiera.",
      },
      { t: "rule" },
      {
        t: "steps",
        title: "Cómo nace una Kasea",
        items: [
          ["Diseño", "Creamos cada estampado desde cero."],
          ["Estampado", "Lo sublimamos en nuestro taller de Valencia."],
          ["A tus manos", "Revisada y enviada en 24/48 h."],
        ],
      },
    ],
    cta: { label: "Explorar diseños", url: "/fundas-sublimacion" },
    cta2: { label: "Crear mi funda", url: "/personalizar" },
  },
  {
    flow: "welcome",
    step: 3,
    name: "Mira lo que opinan nuestros clientes",
    subject: "Antes de elegir, mira lo que opinan",
    preheader: "Opiniones reales de quienes ya la llevan.",
    hero: { src: "/email/hero-opiniones2.jpg", alt: "Dos clientas con sus fundas Kasea" },
    eyebrow: "Opiniones reales",
    heading: "Contado por quien ya la lleva",
    intro: "Preferimos que te lo cuenten ellas.",
    blocks: [
      { t: "reviews", n: 3 },
      { t: "products", n: 2, eyebrow: "Las favoritas", title: "Las que más se repiten" },
    ],
    cta: { label: "Ver todas las opiniones", url: "/#opiniones" },
    cta2: { label: "Lo más vendido", url: "/mas-vendido" },
  },
  {
    flow: "welcome",
    step: 4,
    name: "Dos fundas, más posibilidades",
    subject: "¿Y si no tuvieras que elegir solo una?",
    preheader: "Tu segunda funda, con un 10 % de descuento.",
    hero: { src: "/email/hero-dos-fundas.jpg", alt: "Chica con cuatro fundas Kasea y un regalo" },
    eyebrow: "Más estilos, mejor precio",
    heading: "¿Por qué elegir solo una?",
    intro: "Días de estampados, días de colores. Ten una para cada uno.",
    blocks: [
      {
        t: "offer",
        eyebrow: "Segunda funda",
        big: "−10 %",
        text: "19,99 € + 17,99 € = <strong style=\"color:#fbf7f1;\">37,98 €</strong><br>Se aplica solo en el carrito.",
        note: "Y con 3 fundas, protector de cristal de regalo",
      },
      { t: "products", n: 4, eyebrow: "Elige tu pareja", title: "Combinan de maravilla" },
    ],
    cta: { label: "Elegir mis fundas", url: "/fundas-sublimacion" },
    cta2: { label: "Ver colecciones", url: "/fundas" },
  },
  {
    flow: "welcome",
    step: 5,
    name: "Las dudas antes de comprar",
    subject: "¿Será compatible? ¿Protege? Te lo contamos",
    preheader: "Todo lo que quieres saber, en un minuto.",
    hero: { src: "/email/hero-dudas.jpg", alt: "Chica con funda Kasea animal print" },
    eyebrow: "Compra con tranquilidad",
    heading: "Todo lo que quieres saber",
    blocks: [
      {
        t: "faq",
        items: [
          ["¿Protege de verdad?", "Sí: bordes elevados y protección para la cámara."],
          ["¿Cómo sé si es para mi iPhone?", "Elige tu modelo exacto antes de añadirla al carrito."],
          ["¿Puedo personalizarla?", "Claro. Sube tu foto, imagen o texto y la creamos para ti."],
          ["¿Cuánto cuesta el envío?", "Gratis en pedidos con funda a la península. Llega en 24/48 h."],
          ["¿Y si quiero devolverla?", "Tienes 14 días desde que la recibes. Las personalizadas, al hacerse a tu medida, no admiten devolución salvo defecto."],
        ],
      },
      { t: "icons", items: [["truck", "Envío gratis"], ["return", "14 días"], ["chat", "Ayuda por WhatsApp"], ["lock", "Pago seguro"]] },
    ],
    cta: { label: "Encontrar mi funda", url: "/fundas-sublimacion" },
    cta2: { label: "Escríbenos por WhatsApp", url: `https://wa.me/${WHATSAPP}` },
  },
  {
    flow: "welcome",
    step: 6,
    name: "Una funda que lleva algo tuyo",
    subject: "Hay fotos que merecen estar siempre contigo",
    preheader: "Tu mascota, tu viaje, tu persona favorita.",
    hero: { src: "/email/hero-opiniones.jpg", alt: "Chica con su perro y una funda personalizada con su foto" },
    eyebrow: "Fundas personalizadas",
    heading: "Lleva contigo lo que más quieres",
    intro: "Tu mascota, ese viaje, tu persona favorita. Convertimos tu foto en una funda única.",
    blocks: [
      {
        t: "steps",
        title: "Así de fácil",
        items: [
          ["Sube tu foto", "Desde el móvil, en segundos."],
          ["Elige tu iPhone", "Ajústala y mira cómo queda."],
          ["La creamos", "Estampada en Valencia, en tu casa en 24/48 h."],
        ],
      },
      { t: "offer", eyebrow: "Idea de regalo", big: "Única, como tú", text: "Un regalo que no se olvida: nadie más tendrá una igual." },
    ],
    cta: { label: "Crear mi funda", url: "/personalizar" },
    cta2: { label: "Ver ejemplos", url: "/fundas-personalizadas" },
  },
  {
    flow: "welcome",
    step: 7,
    name: "Tu próxima funda favorita te espera",
    subject: "¿Ya has encontrado tu favorita?",
    preheader: "Diseño propio o personalizada: tú eliges.",
    hero: { src: "/email/hero-favorita.jpg", alt: "Chica con funda Kasea de lunares" },
    eyebrow: "Tu próxima favorita",
    heading: "Ahora te toca elegir",
    intro: "¿Un diseño Kasea o uno creado por ti?",
    blocks: [
      { t: "products", n: 4, eyebrow: "Nuestra selección", title: "Elegidas para ti" },
      { t: "offer", eyebrow: "Recuerda", big: "2.ª funda −10 %", text: "Y con 3 fundas, un protector de cristal de regalo." },
      { t: "reviews", n: 1 },
    ],
    cta: { label: "Descubrir mi funda", url: "/fundas-sublimacion" },
    cta2: { label: "Personalizar ahora", url: "/personalizar" },
  },
  // ---------------- CARRITO ----------------
  {
    flow: "cart",
    step: 1,
    name: "Tu funda sigue en el carrito (2 h)",
    subject: "Tu funda Kasea sigue esperándote",
    preheader: "La hemos guardado para ti.",
    eyebrow: "Tu carrito",
    heading: "Tu funda te está esperando",
    intro: "La hemos guardado para ti. Termina tu pedido en un minuto.",
    blocks: [{ t: "cart" }, { t: "icons" }],
    cta: { label: "Volver a mi carrito", url: "{cart}" },
    cta2: { label: "Seguir explorando", url: "/fundas-sublimacion" },
  },
  {
    flow: "cart",
    step: 2,
    name: "Diseño y protección (24 h)",
    subject: "Diseño sí. Protección también.",
    preheader: "Tu iPhone merece algo más que una funda cualquiera.",
    hero: { src: "/email/hero-proteccion.jpg", alt: "Chica mirando su móvil con funda Kasea de cuadros" },
    eyebrow: "Diseño y protección",
    heading: "Bonita por fuera, segura por dentro",
    intro: "Bordes elevados y cámara protegida, con un diseño que no pasa desapercibido.",
    blocks: [{ t: "cart", title: "Lo que dejaste" }, { t: "reviews", n: 2 }],
    cta: { label: "Recuperar mi pedido", url: "{cart}" },
    cta2: { label: "Conocer Kasea", url: "/" },
  },
  {
    flow: "cart",
    step: 3,
    name: "Último recordatorio con 5 % (48 h)",
    subject: "¿Sigues pensando en esa funda?",
    preheader: "Te dejamos un 5 % para que la termines hoy.",
    eyebrow: "Último aviso",
    heading: "Un pequeño empujón",
    intro: "Tu selección sigue aquí, y te dejamos un detalle para que te la lleves hoy.",
    blocks: [{ t: "code" }, { t: "cart" }, { t: "icons" }],
    cta: { label: "Usar mi descuento", url: "{cart}" },
    cta2: { label: "Ver otros diseños", url: "/fundas-sublimacion" },
  },
  // ---------------- DESPUÉS DE COMPRAR ----------------
  {
    flow: "post",
    step: 1,
    name: "Gracias por elegir Kasea (día 1)",
    subject: "¡Gracias por elegir Kasea, {nombre}!",
    preheader: "Ya estamos preparando tu pedido.",
    hero: { src: "/email/hero-gracias.jpg", alt: "Chica con funda Kasea moteada" },
    eyebrow: "Gracias por tu pedido",
    heading: "Gracias, {nombre}. Ya es tuya",
    intro: "Estamos preparando tu pedido en nuestro taller de Valencia. Te avisaremos en cuanto salga hacia ti.",
    blocks: [
      { t: "cart", title: "Tu pedido" },
      { t: "icons", items: [["clock", "24/48 h"], ["truck", "Seguimiento por correo"], ["chat", "Ayuda por WhatsApp"], ["heart", "Hecha con mimo"]] },
    ],
    cta: { label: "Seguir descubriendo", url: "/fundas-sublimacion" },
    cta2: { label: "¿Dudas? WhatsApp", url: `https://wa.me/${WHATSAPP}` },
  },
  {
    flow: "post",
    step: 2,
    name: "Cómo cuidar tu funda (día 3)",
    subject: "Para que tu funda siga como el primer día",
    preheader: "Cuatro gestos sencillos.",
    hero: { src: "/email/hero-cuidado.jpg", alt: "Tres fundas Kasea: lunares, encaje y perritos" },
    eyebrow: "Guía de cuidado",
    heading: "Como el primer día",
    intro: "Cuatro gestos sencillos para que el color y el brillo duren.",
    blocks: [
      {
        t: "steps",
        items: [
          ["Paño suave", "Límpiala con un paño húmedo."],
          ["Sin químicos", "Nada de alcohol ni productos agresivos."],
          ["Lejos del calor", "Evita el sol directo mucho rato."],
          ["Con cuidado", "Quítala desde una esquina."],
        ],
      },
    ],
    cta: { label: "Descubrir más diseños", url: "/fundas-sublimacion" },
    cta2: { label: "Ver accesorios", url: "/accesorios" },
  },
  {
    flow: "post",
    step: 3,
    name: "Otro estilo para otro día (día 7)",
    subject: "Una funda para cada versión de ti",
    preheader: "Cambiar de funda también es cambiar de look.",
    hero: { src: "/email/hero-otro-estilo.jpg", alt: "Chica con funda Kasea de lunares y otros diseños" },
    eyebrow: "Nuevos diseños",
    heading: "Una funda para cada versión de ti",
    intro: "Un día elegante, otro atrevido. Cambiar de funda también es cambiar de look.",
    blocks: [{ t: "products", n: 4, eyebrow: "Te pueden gustar", title: "Tu próxima Kasea" }],
    cta: { label: "Ver nuevos diseños", url: "/fundas-sublimacion" },
    cta2: { label: "Toda la colección", url: "/fundas" },
  },
  {
    flow: "post",
    step: 4,
    name: "Segunda funda con 10 % (día 21)",
    subject: "Tu segunda Kasea tiene un 10 % de descuento",
    preheader: "Un código solo para ti.",
    hero: { src: "/email/hero-segunda.jpg", alt: "Dos chicas con sus fundas Kasea" },
    eyebrow: "Solo para ti",
    heading: "¿Otra para tu colección?",
    intro: "Como ya tienes tu Kasea, tu próxima funda tiene un 10 % de descuento. Con una sola ya se aplica.",
    blocks: [{ t: "code" }, { t: "products", n: 4, eyebrow: "Elige la siguiente", title: "Tu próximo diseño" }],
    cta: { label: "Elegir mi funda", url: "{cart}" },
    cta2: { label: "Ver diseños", url: "/fundas" },
  },
  {
    flow: "post",
    step: 5,
    name: "Tres fundas y protector (día 28)",
    subject: "Tres diseños y un protector de regalo",
    preheader: "Elige tres y te regalamos el protector de cristal.",
    hero: { src: "/email/hero-tres.jpg", alt: "Tres chicas con sus fundas Kasea" },
    eyebrow: "Pack de tres",
    heading: "Tres estilos, un regalo",
    intro: "Para las que no saben elegir solo una.",
    blocks: [
      {
        t: "offer",
        eyebrow: "Con 3 fundas",
        big: "Protector de regalo",
        text: "Añade 3 fundas al mismo pedido y te regalamos el protector de pantalla de cristal. Además, una sale con un 10 % de descuento.",
      },
      { t: "products", n: 4, eyebrow: "Elige tus tres", title: "Las favoritas ahora" },
    ],
    cta: { label: "Elegir mis tres fundas", url: "/fundas-sublimacion" },
    cta2: { label: "Ver la colección", url: "/fundas" },
  },
  {
    flow: "post",
    step: 6,
    name: "Gracias por formar parte (día 35)",
    subject: "Nos encantará volver a verte",
    preheader: "Comparte Kasea con quien le encantaría.",
    hero: { src: "/email/hero-comunidad.jpg", alt: "Comunidad Kasea: chicas con sus fundas" },
    eyebrow: "Comunidad Kasea",
    heading: "Gracias por formar parte",
    intro: "Nos encanta saber que uno de nuestros diseños te acompaña cada día. ¿Conoces a alguien a quien le encantaría?",
    blocks: [
      {
        t: "split",
        src: "/email/split-personalizada.jpg",
        alt: "Chica con su perro y su funda Kasea",
        eyebrow: "@kasea.store",
        title: "Síguenos en Instagram",
        text: "Novedades, diseños nuevos y fundas de nuestra comunidad.",
        link: { label: "Ir a Instagram", url: "https://www.instagram.com/kasea.store/" },
      },
      { t: "products", n: 2, eyebrow: "Novedades", title: "Lo último del taller" },
    ],
    cta: { label: "Descubrir novedades", url: "/fundas-sublimacion" },
    cta2: { label: "Seguirnos en Instagram", url: "https://www.instagram.com/kasea.store/" },
  },
];

export function getEmailDef(flow: Flow, step: number): EmailDef | undefined {
  return EMAILS.find((e) => e.flow === flow && e.step === step);
}

// ---------------------------------------------------------------------------
// Envío
// ---------------------------------------------------------------------------
async function resendSend(to: string, subject: string, html: string, unsubscribeUrl: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "Kasea Store <onboarding@resend.dev>";
  if (!key || !to) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject,
        html,
        headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!res.ok) console.error("[correos] Resend error:", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("[correos] error enviando:", e);
    return false;
  }
}

async function sentToday(): Promise<number> {
  const d = await db();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await d.from("email_flow_sends").select("id", { count: "exact", head: true }).eq("status", "sent").gte("created_at", since);
  return count ?? 0;
}

/** Reserva el envío (evita duplicados) y lo manda. */
async function sendOnce(flow: Flow, step: number, email: string, ref: string, ctx: RenderCtx): Promise<boolean> {
  const def = getEmailDef(flow, step);
  if (!def) return false;
  const d = await db();
  const { error: lockErr } = await d.from("email_flow_sends").insert({ flow, step, email, ref, status: "sent" });
  if (lockErr) return false; // ya enviado (o en curso)
  const { subject, html } = await renderEmail(def, ctx);
  const ok = await resendSend(email, subject, html, ctx.unsubscribeUrl);
  if (!ok) await d.from("email_flow_sends").update({ status: "error" }).eq("flow", flow).eq("ref", ref).eq("step", step);
  return ok;
}

async function markSkipped(flow: Flow, steps: number[], email: string, ref: string) {
  const d = await db();
  if (!steps.length) return;
  await d.from("email_flow_sends").upsert(
    steps.map((step) => ({ flow, step, email, ref, status: "skipped" })),
    { onConflict: "flow,ref,step", ignoreDuplicates: true },
  );
}

export async function flowEnabled(flow: Flow): Promise<boolean> {
  const d = await db();
  const { data, error } = await d.from("email_flow_settings").select("enabled").eq("flow", flow).maybeSingle();
  if (error) return false;
  return !!data?.enabled;
}

function fmtUntil(d: Date): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
}

async function hasOrderSince(email: string, sinceIso: string | null): Promise<boolean> {
  const d = await db();
  let q = d.from("orders").select("id").ilike("email", email).not("status", "in", "(cancelled,refunded)").limit(1);
  if (sinceIso) q = q.gte("created_at", sinceIso);
  const { data } = await q;
  return !!(data && data.length);
}

async function isUnsubscribed(email: string): Promise<boolean> {
  const d = await db();
  const [n, o] = await Promise.all([
    d.from("newsletter_subscribers").select("unsubscribed_at").eq("email", email).maybeSingle(),
    d.from("cart_reminder_optouts").select("email").eq("email", email).maybeSingle(),
  ]);
  return !!n.data?.unsubscribed_at || !!o.data;
}

// ---------------------------------------------------------------------------
// BIENVENIDA
// ---------------------------------------------------------------------------
async function welcomeCtx(sub: { email: string; prize: string | null; discount_code: string | null }, step: number): Promise<RenderCtx> {
  let gift: RenderCtx["gift"] = null;
  if (step === 1 && sub.discount_code?.startsWith("REGALO-")) {
    const d = await db();
    const { data } = await d.from("discount_codes").select("expires_at").eq("code", sub.discount_code).maybeSingle();
    const until = data?.expires_at ? new Date(data.expires_at) : new Date(Date.now() + 30 * 86_400_000);
    gift = { label: sub.prize ?? "Un regalo", code: sub.discount_code, until: fmtUntil(until) };
  }
  return { email: sub.email, firstName: null, unsubscribeUrl: await newsletterUnsubUrl(sub.email), gift };
}

/** Correo 1 de bienvenida al momento (lo llama la ruleta). */
export async function sendWelcomeNow(sub: { email: string; prize: string | null; discount_code: string | null }): Promise<boolean> {
  return sendOnce("welcome", 1, sub.email, sub.email, await welcomeCtx(sub, 1));
}

async function runWelcome(budget: { left: number }) {
  const d = await db();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data: subs } = await d
    .from("newsletter_subscribers")
    .select("email, created_at, prize, discount_code, unsubscribed_at")
    .is("unsubscribed_at", null)
    .gte("created_at", since)
    .limit(2000);
  const list = (subs ?? []) as any[];
  if (!list.length) return;
  const emails = list.map((s) => s.email);
  const { data: sends } = await d.from("email_flow_sends").select("flow, step, email, created_at, status").in("email", emails).limit(20000);
  const now = new Date();
  const today = madridParts(now);
  for (const s of list) {
    if (budget.left <= 0) return;
    const mine = ((sends ?? []) as any[]).filter((x) => x.email === s.email);
    const welcome = mine.filter((x) => x.flow === "welcome");
    const maxStep = welcome.reduce((m, x) => Math.max(m, x.step), 0);
    const next = maxStep + 1;
    if (next > 7) continue;
    // Si compra, sale de la bienvenida.
    if (await hasOrderSince(s.email, null)) {
      await markSkipped("welcome", [1, 2, 3, 4, 5, 6, 7].filter((n) => n >= next), s.email, s.email);
      continue;
    }
    if (next > 1) {
      const signup = madridParts(new Date(s.created_at)).date;
      const dueDate = addDays(signup, next - 1);
      if (today.date < dueDate || (today.date === dueDate && today.hour < WELCOME_HOUR)) continue;
      if (today.hour < 9 || today.hour >= 22) continue; // nunca de madrugada
      const last = welcome.reduce((m, x) => (x.created_at > m ? x.created_at : m), "");
      if (last && now.getTime() - new Date(last).getTime() < 18 * 3600_000) continue; // uno al día
      // Ese día ya recibió uno de carrito: la bienvenida espera a mañana.
      const cartToday = mine.some((x) => x.flow === "cart" && x.status === "sent" && madridParts(new Date(x.created_at)).date === today.date);
      if (cartToday) continue;
    }
    const ok = await sendOnce("welcome", next, s.email, s.email, await welcomeCtx(s, next));
    if (ok) budget.left--;
  }
}

// ---------------------------------------------------------------------------
// CARRITO
// ---------------------------------------------------------------------------
type CartItem = NonNullable<RenderCtx["cartItems"]>[number];

/** Pantalla de pago de Stripe caducada (2 h) → carrito abandonado con su enlace. */
export async function registerStripeAbandon(args: {
  sessionId: string;
  email: string;
  name: string | null;
  startedAt: Date;
  items: CartItem[];
}): Promise<void> {
  const d = await db();
  const email = args.email.trim().toLowerCase();
  // Si ya tenía uno abierto (p. ej. de la ruleta), se sustituye por este, que tiene el enlace para recuperar.
  await d.from("cart_abandons").update({ closed_at: new Date().toISOString(), close_reason: "replaced" }).eq("email", email).is("closed_at", null).eq("step_sent", 0);
  await d.from("cart_abandons").upsert(
    {
      email,
      customer_name: args.name,
      source: "stripe",
      ref: args.sessionId,
      started_at: args.startedAt.toISOString(),
      items: args.items,
      recover_url: `/recuperar/${encodeURIComponent(args.sessionId)}`,
    },
    { onConflict: "ref", ignoreDuplicates: true },
  );
  await processCarts({ left: Math.max(0, DAILY_CAP - (await sentToday())) }, email);
}

/** Gente de la ruleta que añadió a la bolsa y no ha pagado. */
async function detectVisitorCarts() {
  const d = await db();
  const { data: subs, error } = await d.from("newsletter_subscribers").select("email, visitor_id").is("unsubscribed_at", null).not("visitor_id", "is", null).limit(5000);
  if (error || !subs?.length) return;
  const byVid = new Map<string, string>(((subs ?? []) as any[]).map((s) => [s.visitor_id, s.email]));
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const { data: events } = await d
    .from("site_events")
    .select("visitor_id, event, product_handle, created_at")
    .in("visitor_id", [...byVid.keys()])
    .in("event", ["add_to_cart", "begin_checkout"])
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(20000);
  const per = new Map<string, { lastAdd: string; lastPay: string; handles: string[] }>();
  for (const e of (events ?? []) as any[]) {
    const cur = per.get(e.visitor_id) ?? { lastAdd: "", lastPay: "", handles: [] };
    if (e.event === "add_to_cart") {
      cur.lastAdd = e.created_at;
      if (e.product_handle && !cur.handles.includes(e.product_handle)) cur.handles.push(e.product_handle);
    } else cur.lastPay = e.created_at;
    per.set(e.visitor_id, cur);
  }
  for (const [vid, info] of per) {
    if (!info.lastAdd) continue;
    const email = byVid.get(vid)!;
    const lastAdd = new Date(info.lastAdd);
    // Si fue a pagar a Stripe después, de eso se encarga el carrito de Stripe (con enlace).
    if (info.lastPay && info.lastPay > info.lastAdd && Date.now() - new Date(info.lastPay).getTime() < 3 * 3600_000) continue;
    if (await hasOrderSince(email, new Date(lastAdd.getTime() - 3600_000).toISOString())) continue;
    const { data: open } = await d.from("cart_abandons").select("id, source, started_at, step_sent").eq("email", email).is("closed_at", null).maybeSingle();
    const items = await itemsForHandles(info.handles.slice(-4));
    if (!items.length) continue;
    if (open) {
      // Sigue añadiendo antes del primer correo: se reinicia la cuenta.
      if (open.source === "visitor" && open.step_sent === 0 && info.lastAdd > open.started_at) {
        await d.from("cart_abandons").update({ started_at: info.lastAdd, items }).eq("id", open.id);
      }
      continue;
    }
    // Ya tuvo un carrito por esta misma visita.
    const { data: prev } = await d.from("cart_abandons").select("id").eq("email", email).gte("started_at", new Date(lastAdd.getTime() - 60_000).toISOString()).limit(1);
    if (prev && prev.length) continue;
    if (Date.now() - lastAdd.getTime() > 47 * 3600_000) continue;
    await d.from("cart_abandons").insert({ email, source: "visitor", ref: `v:${crypto.randomUUID()}`, started_at: info.lastAdd, items });
  }
}

async function itemsForHandles(handles: string[]): Promise<CartItem[]> {
  if (!handles.length) return [];
  const d = await db();
  const { data } = await d.from("products").select("handle, title, product_variants(price_cents, position), product_images(url, position)").in("handle", handles);
  return ((data ?? []) as any[]).map((p) => ({
    title: p.title,
    quantity: 1,
    unit_price_cents: [...(p.product_variants ?? [])].sort((a: any, b: any) => a.position - b.position)[0]?.price_cents ?? 0,
    imageUrl: abs([...(p.product_images ?? [])].sort((a: any, b: any) => a.position - b.position)[0]?.url ?? null),
    model: null,
    url: `/product/${p.handle}`,
  }));
}

async function processCarts(budget: { left: number }, onlyEmail?: string) {
  const d = await db();
  let q = d.from("cart_abandons").select("*").is("closed_at", null).limit(500);
  if (onlyEmail) q = q.eq("email", onlyEmail);
  const { data } = await q;
  const now = Date.now();
  for (const c of (data ?? []) as any[]) {
    if (budget.left <= 0) return;
    const close = (reason: string) => d.from("cart_abandons").update({ closed_at: new Date().toISOString(), close_reason: reason }).eq("id", c.id);
    const started = new Date(c.started_at).getTime();
    if (now - started > 4 * 86_400_000) {
      await close("expired");
      continue;
    }
    // Antes de CADA correo: ¿ya compró? ¿se dio de baja?
    if (await hasOrderSince(c.email, new Date(started - 10 * 60_000).toISOString())) {
      await close("purchased");
      continue;
    }
    if (await isUnsubscribed(c.email)) {
      await close("unsubscribed");
      continue;
    }
    const step = Number(c.step_sent) + 1;
    if (step > 3) {
      await close("done");
      continue;
    }
    if (now < started + CART_DELAYS_H[step - 1] * 3600_000) continue;

    const items = (Array.isArray(c.items) ? c.items : []) as CartItem[];
    let cartUrl = c.recover_url || items.find((i) => i.url)?.url || "/fundas-sublimacion";
    let cartCode: RenderCtx["cartCode"] = null;
    if (step === 3) {
      let code: string | null = c.discount_code;
      const until = new Date(now + CART_CODE_HOURS * 3600_000);
      if (!code) {
        for (let i = 0; i < 5 && !code; i++) {
          const candidate = randomCode("CARRITO");
          const { error } = await d.from("discount_codes").insert({
            code: candidate,
            percent: CART_CODE_PERCENT,
            max_uses: 1,
            expires_at: until.toISOString(),
            active: true,
            note: `Carrito abandonado ${CART_CODE_PERCENT} %: ${c.email}`,
          });
          if (!error) code = candidate;
        }
        if (code) await d.from("cart_abandons").update({ discount_code: code }).eq("id", c.id);
      }
      if (code) {
        cartCode = { code, until: fmtUntil(until) };
        cartUrl += `${cartUrl.includes("?") ? "&" : "?"}codigo=${encodeURIComponent(code)}`;
      }
    }
    // Suscrito → baja de novedades; si solo dejó el correo en Stripe → baja de avisos.
    const { data: sub } = await d.from("newsletter_subscribers").select("email").eq("email", c.email).maybeSingle();
    const ctx: RenderCtx = {
      email: c.email,
      firstName: c.customer_name ? String(c.customer_name).trim().split(/\s+/)[0] : null,
      unsubscribeUrl: sub ? await newsletterUnsubUrl(c.email) : await cartUnsubUrl(c.email),
      cartItems: items,
      cartUrl,
      cartCode,
    };
    const ok = await sendOnce("cart", step, c.email, c.ref, ctx);
    if (ok) budget.left--;
    await d.from("cart_abandons").update({ step_sent: step, ...(step === 3 ? { closed_at: new Date().toISOString(), close_reason: "done" } : {}) }).eq("id", c.id);
  }
}

// ---------------------------------------------------------------------------
// DESPUÉS DE COMPRAR
// ---------------------------------------------------------------------------
type PostOrder = {
  id: string;
  email: string;
  customer_name: string | null;
  created_at: string;
  status: string;
  order_items: Array<{ title: string; quantity: number; unit_price_cents: number; product_handle: string | null; attributes: any }>;
};

function caseCount(o: PostOrder): number {
  return (o.order_items ?? [])
    .filter((it) => (Array.isArray(it.attributes) ? it.attributes : []).some((a: any) => a?.key === "Modelo"))
    .reduce((n, it) => n + Number(it.quantity ?? 1), 0);
}

async function orderItemsForEmail(o: PostOrder): Promise<CartItem[]> {
  const handles = [...new Set((o.order_items ?? []).map((i) => i.product_handle).filter(Boolean) as string[])];
  const imgs = new Map<string, string | null>();
  if (handles.length) {
    const d = await db();
    const { data } = await d.from("products").select("handle, product_images(url, position)").in("handle", handles);
    for (const p of (data ?? []) as any[]) imgs.set(p.handle, abs([...(p.product_images ?? [])].sort((a: any, b: any) => a.position - b.position)[0]?.url ?? null));
  }
  return (o.order_items ?? []).map((it) => ({
    title: it.title,
    quantity: Number(it.quantity ?? 1),
    unit_price_cents: Number(it.unit_price_cents ?? 0),
    imageUrl: it.product_handle ? imgs.get(it.product_handle) ?? null : null,
    model: (Array.isArray(it.attributes) ? it.attributes : []).find((a: any) => a?.key === "Modelo")?.value ?? null,
    url: it.product_handle ? `/product/${it.product_handle}` : null,
  }));
}

async function runPost(budget: { left: number }) {
  const d = await db();
  const { data: setting } = await d.from("email_flow_settings").select("enabled_since").eq("flow", "post").maybeSingle();
  const since = setting?.enabled_since ? new Date(setting.enabled_since) : new Date();
  const from = new Date(Math.max(since.getTime(), Date.now() - 40 * 86_400_000)).toISOString();
  const { data: orders } = await d
    .from("orders")
    .select("id, email, customer_name, created_at, status, order_items(title, quantity, unit_price_cents, product_handle, attributes)")
    .not("email", "is", null)
    .gte("created_at", from)
    .order("created_at", { ascending: true })
    .limit(2000);
  const list = ((orders ?? []) as PostOrder[]).filter((o) => String(o.email ?? "").includes("@"));
  if (!list.length) return;
  const emails = [...new Set(list.map((o) => o.email.trim().toLowerCase()))];
  const { data: sends } = await d.from("email_flow_sends").select("flow, step, email, ref, created_at, status").in("email", emails).limit(20000);
  const allSends = (sends ?? []) as any[];
  const now = new Date();
  const today = madridParts(now);
  for (const o of list) {
    if (budget.left <= 0) return;
    const email = o.email.trim().toLowerCase();
    const mine = allSends.filter((x) => x.email === email);
    const done = mine.filter((x) => x.flow === "post" && x.ref === o.id);
    const maxStep = done.reduce((m, x) => Math.max(m, x.step), 0);
    const next = maxStep + 1;
    if (next > POST_DAYS.length) continue;
    const rest = POST_DAYS.map((_, i) => i + 1).filter((n) => n >= next);
    // Pedido cancelado/reembolsado, o ya hizo otro pedido después (ese empieza su propia secuencia).
    if (o.status === "cancelled" || o.status === "refunded") {
      await markSkipped("post", rest, email, o.id);
      continue;
    }
    const newer = list.some((x) => x.email.trim().toLowerCase() === email && x.created_at > o.created_at && x.status !== "cancelled" && x.status !== "refunded");
    if (newer) {
      await markSkipped("post", rest, email, o.id);
      continue;
    }
    if (await isUnsubscribed(email)) {
      await markSkipped("post", rest, email, o.id);
      continue;
    }
    const dueDate = addDays(madridParts(new Date(o.created_at)).date, POST_DAYS[next - 1]);
    if (today.date < dueDate || (today.date === dueDate && today.hour < WELCOME_HOUR)) continue;
    if (today.hour < 9 || today.hour >= 22) continue;
    // Ese día ya recibió otro correo automático: espera a mañana.
    if (mine.some((x) => x.status === "sent" && madridParts(new Date(x.created_at)).date === today.date)) continue;
    // Si ya tiene 2 o más fundas, no tiene sentido la 2.ª funda; si compró 3, tampoco la de 3.
    const cases = caseCount(o);
    if ((next === 4 && cases >= 2) || (next === 5 && cases >= 3)) {
      await markSkipped("post", [next], email, o.id);
      continue;
    }
    const items = await orderItemsForEmail(o);
    let cartCode: RenderCtx["cartCode"] = null;
    let cartUrl = "/fundas-sublimacion";
    if (next === 4) {
      const until = new Date(now.getTime() + POST_CODE_DAYS * 86_400_000);
      let code: string | null = null;
      for (let i = 0; i < 5 && !code; i++) {
        const candidate = randomCode("SEGUNDA");
        const { error } = await d.from("discount_codes").insert({
          code: candidate,
          percent: POST_CODE_PERCENT,
          max_uses: 1,
          expires_at: until.toISOString(),
          active: true,
          note: `Segunda funda ${POST_CODE_PERCENT} %: ${email}`,
        });
        if (!error) code = candidate;
      }
      if (!code) continue; // se reintenta en la siguiente vuelta
      cartCode = { code, until: fmtUntil(until), percent: POST_CODE_PERCENT };
      cartUrl = `/fundas-sublimacion?codigo=${encodeURIComponent(code)}`;
    }
    const ctx: RenderCtx = {
      email,
      firstName: o.customer_name ? String(o.customer_name).trim().split(/\s+/)[0] : null,
      unsubscribeUrl: await cartUnsubUrl(email),
      cartItems: items,
      cartUrl,
      cartCode,
      excludeHandles: items.map((i) => (i.url ?? "").replace("/product/", "")).filter(Boolean),
    };
    const ok = await sendOnce("post", next, email, o.id, ctx);
    if (ok) {
      budget.left--;
      allSends.push({ flow: "post", step: next, email, ref: o.id, created_at: new Date().toISOString(), status: "sent" });
    }
  }
}

// ---------------------------------------------------------------------------
// Lo que ejecuta el reloj cada 10 minutos
// ---------------------------------------------------------------------------
export async function runEmailFlows(): Promise<{ ok: true; sent: number }> {
  const budget = { left: Math.max(0, DAILY_CAP - (await sentToday())) };
  const start = budget.left;
  if (await flowEnabled("cart")) {
    await detectVisitorCarts();
    await processCarts(budget);
  }
  if (await flowEnabled("welcome")) await runWelcome(budget);
  if (await flowEnabled("post")) await runPost(budget);
  return { ok: true, sent: start - budget.left };
}

// ---------------------------------------------------------------------------
// Pruebas desde el Admin
// ---------------------------------------------------------------------------
export async function sendTestEmail(flow: Flow, step: number, to: string): Promise<boolean> {
  const def = getEmailDef(flow, step);
  if (!def) return false;
  const best = await bestSellers(2);
  const ctx: RenderCtx = {
    email: to,
    firstName: null,
    unsubscribeUrl: `${siteUrl()}/novedades/baja`,
    cartItems: best.map((p) => ({ title: p.title, quantity: 1, unit_price_cents: p.priceCents, imageUrl: p.image, model: "iPhone 15 Pro Max", url: p.url })),
    cartUrl: best[0]?.url ?? "/fundas-sublimacion",
    cartCode:
      step === 3 && flow === "cart"
        ? { code: "CARRITO-PRUEBA", until: fmtUntil(new Date(Date.now() + 48 * 3600_000)) }
        : step === 4 && flow === "post"
          ? { code: "SEGUNDA-PRUEBA", until: fmtUntil(new Date(Date.now() + POST_CODE_DAYS * 86_400_000)), percent: POST_CODE_PERCENT }
          : null,
  };
  const { subject, html } = await renderEmail(def, ctx);
  return resendSend(to, `[PRUEBA] ${subject}`, html, ctx.unsubscribeUrl);
}

export async function flowStats() {
  const d = await db();
  const [{ data: sends }, { data: carts }, { data: settings }] = await Promise.all([
    d.from("email_flow_sends").select("flow, step, status").limit(50000),
    d.from("cart_abandons").select("close_reason, closed_at, step_sent").limit(20000),
    d.from("email_flow_settings").select("flow, enabled"),
  ]);
  const counts: Record<string, number> = {};
  for (const s of (sends ?? []) as any[]) if (s.status === "sent") counts[`${s.flow}:${s.step}`] = (counts[`${s.flow}:${s.step}`] ?? 0) + 1;
  const cartList = (carts ?? []) as any[];

  // Atribución (como Klaviyo): pedido hecho en los 5 días siguientes a recibir un correo de la secuencia.
  const sentRows = ((sends ?? []) as any[]).filter((s) => s.status === "sent");
  const attributed: Record<Flow, { orders: number; revenueCents: number; recipients: number }> = {
    welcome: { orders: 0, revenueCents: 0, recipients: 0 },
    cart: { orders: 0, revenueCents: 0, recipients: 0 },
    post: { orders: 0, revenueCents: 0, recipients: 0 },
  };
  if (sentRows.length) {
    const { data: withDates } = await d.from("email_flow_sends").select("flow, email, created_at").eq("status", "sent").limit(50000);
    const byEmail = new Map<string, Array<{ flow: Flow; at: number }>>();
    for (const r of (withDates ?? []) as any[]) {
      const k = String(r.email).toLowerCase();
      const arr = byEmail.get(k) ?? [];
      arr.push({ flow: r.flow, at: new Date(r.created_at).getTime() });
      byEmail.set(k, arr);
    }
    for (const f of ["welcome", "cart", "post"] as Flow[]) {
      attributed[f].recipients = [...byEmail.values()].filter((a) => a.some((x) => x.flow === f)).length;
    }
    const { data: orders } = await d
      .from("orders")
      .select("email, created_at, total_cents")
      .in("email", [...byEmail.keys()])
      .not("status", "in", "(cancelled,refunded)")
      .limit(20000);
    for (const o of (orders ?? []) as any[]) {
      const at = new Date(o.created_at).getTime();
      const got = byEmail.get(String(o.email).toLowerCase()) ?? [];
      // Se lo queda el correo más reciente antes del pedido (carrito gana si coincide).
      const prev = got.filter((g) => g.at <= at && at - g.at <= 5 * 86_400_000).sort((a, b) => b.at - a.at)[0];
      if (prev) {
        attributed[prev.flow].orders++;
        attributed[prev.flow].revenueCents += Number(o.total_cents ?? 0);
      }
    }
  }
  return {
    enabled: Object.fromEntries(((settings ?? []) as any[]).map((s) => [s.flow, !!s.enabled])) as Record<Flow, boolean>,
    counts,
    carts: {
      total: cartList.length,
      open: cartList.filter((c) => !c.closed_at).length,
      recovered: cartList.filter((c) => c.close_reason === "purchased" && Number(c.step_sent) >= 1).length,
    },
    attributed,
    emails: EMAILS.map((e) => ({ flow: e.flow, step: e.step, name: e.name, subject: e.subject })),
  };
}
