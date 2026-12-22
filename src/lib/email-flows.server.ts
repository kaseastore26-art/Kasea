/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// CORREOS AUTOMÁTICOS (solo servidor)
//
//   BIENVENIDA (7): al jugar a la ruleta. Correo 1 al momento; del 2 al 7, un
//                   día cada uno a las 19:00 (hora de Madrid). Si compra, para.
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

export type Flow = "welcome" | "cart";

const TZ = "Europe/Madrid";
const WELCOME_HOUR = 19;
const DAILY_CAP = Number(process.env.EMAIL_FLOWS_DAILY_CAP || 80);
const CART_DELAYS_H = [2, 24, 48];
const CART_CODE_PERCENT = 5;
const CART_CODE_HOURS = 48;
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

async function bestSellers(n: number): Promise<ProductCard[]> {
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
    .filter((p) => !COMBO_HANDLES.includes(p.handle) && isCaseProduct(p.tags))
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
// Plantilla
// ---------------------------------------------------------------------------
type Block =
  | { t: "p"; text: string }
  | { t: "h"; text: string }
  | { t: "ul"; items: string[] }
  | { t: "box"; title: string; lines: string[] }
  | { t: "small"; text: string }
  | { t: "products"; n: number; title?: string }
  | { t: "reviews"; n: number }
  | { t: "image"; src: string; alt: string }
  | { t: "cart" }
  | { t: "code" }
  | { t: "gift" };

type EmailDef = {
  flow: Flow;
  step: number;
  name: string;
  subject: string;
  preheader: string;
  header: "banner" | "slogan";
  heading?: string;
  blocks: Block[];
  cta: { label: string; url: string };
  cta2?: { label: string; url: string };
  trust: string;
  ps: string;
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
  cartCode?: { code: string; until: string } | null;
};

const F_SANS = "Helvetica,Arial,sans-serif";
const F_SERIF = "Georgia,'Times New Roman',serif";
const C = { bg: "#f3eee6", card: "#fbf7f1", ink: "#1a1a1a", text: "#333333", muted: "#7a6f64", line: "#e5dccd", brass: "#b8975a", coffee: "#5a4232" };

function button(label: string, href: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 10px;"><tr><td align="center" bgcolor="#000000" style="background:#000000;">
<a href="${esc(href)}" style="display:block;padding:16px 10px;font-family:${F_SANS};font-size:12px;letter-spacing:3px;color:#fbf7f1;text-decoration:none;text-transform:uppercase;">${esc(label)}</a></td></tr></table>`;
}

function productGrid(list: ProductCard[], campaign: string, content: string): string {
  if (!list.length) return "";
  const cells = list.map(
    (p) => `<td width="50%" valign="top" style="padding:0 6px 14px;">
<a href="${esc(utm(p.url, campaign, content))}" style="text-decoration:none;color:${C.ink};">
${p.image ? `<img src="${esc(p.image)}" alt="${esc(`Funda Kasea ${p.title} para iPhone`)}" width="250" style="display:block;width:100%;height:auto;border:0;">` : ""}
<p style="margin:8px 0 2px;font-family:${F_SANS};font-size:13px;color:${C.ink};">${esc(p.title)}</p>
<p style="margin:0;font-family:${F_SANS};font-size:13px;font-weight:bold;color:${C.ink};">${euros(p.priceCents)}</p></a></td>`,
  );
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td width="50%"></td>'}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("")}</table>`;
}

function stars(n: number): string {
  return `<span style="color:${C.brass};letter-spacing:2px;">${"★".repeat(n)}${"☆".repeat(5 - n)}</span>`;
}

async function renderBlocks(def: EmailDef, ctx: RenderCtx): Promise<string> {
  const campaign = def.flow === "welcome" ? "welcome" : "carrito";
  const out: string[] = [];
  for (const b of def.blocks) {
    switch (b.t) {
      case "p":
        out.push(`<p style="margin:0 0 14px;font-family:${F_SANS};font-size:15px;line-height:1.6;color:${C.text};">${b.text}</p>`);
        break;
      case "h":
        out.push(`<p style="margin:18px 0 6px;font-family:${F_SANS};font-size:12px;letter-spacing:2px;font-weight:bold;color:${C.ink};text-transform:uppercase;">${b.text}</p>`);
        break;
      case "small":
        out.push(`<p style="margin:0 0 14px;font-family:${F_SANS};font-size:12px;line-height:1.5;color:${C.muted};font-style:italic;">${b.text}</p>`);
        break;
      case "ul":
        out.push(
          `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:2px 0 14px;">${b.items
            .map(
              (i) => `<tr><td valign="top" style="padding:5px 10px 5px 2px;font-family:${F_SANS};font-size:15px;color:${C.brass};">•</td><td style="padding:5px 0;font-family:${F_SANS};font-size:15px;line-height:1.5;color:${C.text};">${i}</td></tr>`,
            )
            .join("")}</table>`,
        );
        break;
      case "box":
        out.push(
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px;"><tr><td style="background:#efe4d6;padding:16px 18px;">
<p style="margin:0 0 6px;font-family:${F_SANS};font-size:12px;letter-spacing:2px;font-weight:bold;color:${C.ink};text-transform:uppercase;">${b.title}</p>
${b.lines.map((l) => `<p style="margin:0 0 4px;font-family:${F_SANS};font-size:14px;line-height:1.5;color:${C.text};">${l}</p>`).join("")}</td></tr></table>`,
        );
        break;
      case "image":
        out.push(`<img src="${esc(abs(b.src)!)}" alt="${esc(b.alt)}" width="540" style="display:block;width:100%;height:auto;border:0;margin:4px 0 18px;">`);
        break;
      case "products": {
        const list = await bestSellers(b.n);
        if (list.length)
          out.push(
            `<p style="margin:20px 0 12px;font-family:${F_SERIF};font-size:20px;text-align:center;color:${C.ink};">${esc(b.title ?? "Las más vendidas")}</p>${productGrid(list, campaign, `e${def.step}_productos`)}`,
          );
        break;
      }
      case "reviews": {
        const list = await topReviews(b.n);
        if (list.length)
          out.push(
            list
              .map(
                (r) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;"><tr><td style="border:1px solid ${C.line};background:#ffffff;padding:14px 16px;">
<p style="margin:0 0 6px;font-family:${F_SANS};font-size:14px;">${stars(r.rating)}</p>
<p style="margin:0 0 8px;font-family:${F_SERIF};font-size:15px;line-height:1.5;color:${C.ink};font-style:italic;">“${esc(r.body)}”</p>
<p style="margin:0;font-family:${F_SANS};font-size:12px;color:${C.muted};">${esc(r.name)} · Compra verificada${r.product ? ` · ${esc(r.product)}` : ""}</p></td></tr></table>`,
              )
              .join(""),
          );
        break;
      }
      case "cart": {
        const items = ctx.cartItems ?? [];
        if (items.length)
          out.push(
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 10px;border-top:1px solid ${C.line};">${items
              .map(
                (it) => `<tr><td width="92" valign="top" style="padding:14px 14px 14px 0;border-bottom:1px solid ${C.line};">
${it.imageUrl ? `<a href="${esc(utm(it.url || ctx.cartUrl || "/", campaign, `e${def.step}_producto`))}"><img src="${esc(abs(it.imageUrl)!)}" alt="${esc(`Funda Kasea ${it.title}`)}" width="78" style="display:block;width:78px;height:auto;border:0;"></a>` : ""}</td>
<td valign="top" style="padding:14px 0;border-bottom:1px solid ${C.line};font-family:${F_SANS};">
<p style="margin:0 0 4px;font-family:${F_SERIF};font-size:17px;color:${C.ink};">${esc(it.title)}</p>
${it.model ? `<p style="margin:0 0 4px;font-size:13px;color:${C.muted};">Modelo: ${esc(it.model)}</p>` : ""}
<p style="margin:0;font-size:14px;color:${C.ink};">${it.quantity > 1 ? `${it.quantity} × ` : ""}${euros(it.unit_price_cents)}</p></td></tr>`,
              )
              .join("")}</table>`,
          );
        break;
      }
      case "code":
        if (ctx.cartCode)
          out.push(
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 16px;"><tr><td align="center" style="border:1px dashed ${C.brass};background:#ffffff;padding:18px 12px;">
<p style="margin:0 0 6px;font-family:${F_SANS};font-size:12px;letter-spacing:2px;color:${C.muted};text-transform:uppercase;">Tu ${CART_CODE_PERCENT} % de descuento</p>
<p style="margin:0 0 6px;font-family:'Courier New',monospace;font-size:24px;letter-spacing:3px;font-weight:bold;color:${C.ink};">${esc(ctx.cartCode.code)}</p>
<p style="margin:0;font-family:${F_SANS};font-size:12px;color:${C.muted};">Se aplica solo con el botón. Válido hasta el ${esc(ctx.cartCode.until)} y para un pedido.</p></td></tr></table>`,
          );
        break;
      case "gift":
        if (ctx.gift)
          out.push(
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;"><tr><td align="center" style="border:1px dashed ${C.brass};background:#ffffff;padding:18px 12px;">
<p style="margin:0 0 4px;font-family:${F_SANS};font-size:12px;letter-spacing:2px;color:${C.muted};text-transform:uppercase;">Tu premio de la ruleta</p>
<p style="margin:0 0 8px;font-family:${F_SERIF};font-size:20px;color:${C.coffee};">${esc(ctx.gift.label)}</p>
<p style="margin:0 0 8px;font-family:'Courier New',monospace;font-size:22px;letter-spacing:3px;font-weight:bold;color:${C.ink};">${esc(ctx.gift.code)}</p>
<p style="margin:0 0 12px;font-family:${F_SANS};font-size:13px;line-height:1.5;color:${C.text};">Haz tu pedido y escríbenos por WhatsApp con este código: te añadimos tu regalo en el mismo paquete. Válido hasta el ${esc(ctx.gift.until)}.</p>
<a href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hola, me ha tocado ${ctx.gift.label} en la ruleta. Mi código es ${ctx.gift.code}`)}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-family:${F_SANS};font-size:12px;letter-spacing:2px;text-transform:uppercase;padding:12px 22px;">Pedir mi regalo por WhatsApp</a></td></tr></table>`,
          );
        break;
    }
  }
  return out.join("\n");
}

export async function renderEmail(def: EmailDef, ctx: RenderCtx): Promise<{ subject: string; html: string }> {
  const site = siteUrl();
  const campaign = def.flow === "welcome" ? "welcome" : "carrito";
  const hello = ctx.firstName ? `Hola, ${esc(ctx.firstName)}:` : "Hola:";
  const subject = def.subject.replace("{nombre}", ctx.firstName ?? "").replace(/^,\s*/, "").trim();
  const ctaUrl = def.cta.url === "{cart}" ? ctx.cartUrl || "/fundas-sublimacion" : def.cta.url;
  const header =
    def.header === "banner"
      ? `<tr><td align="center" style="padding:22px 0 16px;"><a href="${esc(utm("/", campaign, `e${def.step}_logo`))}"><img src="${site}/brand/kasea-logo-email.png" alt="Kasea" width="140" style="display:block;width:140px;height:auto;border:0;"></a></td></tr>
<tr><td><img src="${site}/brand/email-banner.jpg" alt="Funda Kasea con diseño de lunares para iPhone" width="600" style="display:block;width:100%;height:auto;border:0;"></td></tr>`
      : `<tr><td align="center" style="padding:24px 0 6px;"><a href="${esc(utm("/", campaign, `e${def.step}_logo`))}"><img src="${site}/brand/kasea-logo-email.png" alt="Kasea" width="140" style="display:block;width:140px;height:auto;border:0;"></a></td></tr>
<tr><td align="center" style="padding:0 0 18px;font-family:${F_SANS};font-size:11px;letter-spacing:4px;color:${C.brass};">ESTILO QUE TE PROTEGE</td></tr>
<tr><td style="padding:0 30px;"><div style="height:1px;line-height:1px;background:${C.line};">&nbsp;</div></td></tr>`;

  const body = await renderBlocks(def, ctx);
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(def.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};">
${header}
<tr><td style="padding:26px 30px 6px;">
<p style="margin:0 0 8px;font-family:${F_SANS};font-size:15px;color:${C.text};">${hello}</p>
${def.heading ? `<h1 style="margin:0 0 16px;font-family:${F_SERIF};font-size:28px;line-height:1.2;font-weight:normal;color:${C.ink};">${def.heading}</h1>` : ""}
${body}
${button(def.cta.label, utm(ctaUrl, campaign, `e${def.step}_cta_principal`))}
${def.cta2 ? `<p style="margin:0 0 20px;text-align:center;"><a href="${esc(utm(def.cta2.url, campaign, `e${def.step}_cta_secundario`))}" style="font-family:${F_SANS};font-size:13px;color:${C.ink};text-decoration:underline;letter-spacing:1px;">${esc(def.cta2.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:16px 30px;border-top:1px solid ${C.line};text-align:center;font-family:${F_SANS};font-size:12px;color:${C.muted};">${esc(def.trust)}</td></tr>
<tr><td style="padding:4px 30px 10px;font-family:${F_SANS};font-size:14px;line-height:1.5;color:#5a4f45;font-style:italic;">PD: ${esc(def.ps)}</td></tr>
<tr><td style="padding:16px 30px 26px;text-align:center;font-family:${F_SANS};font-size:11px;line-height:1.7;color:#9a9086;">
Kasea Store · Burjassot (Valencia) · <a href="https://www.instagram.com/kasea.store/" style="color:#7a6f64;">Instagram @kasea.store</a><br>
${def.flow === "welcome" ? "Recibes este correo porque te apuntaste en kasea.es." : "Recibes este correo porque dejaste un pedido a medias en kasea.es."}
<a href="${esc(ctx.unsubscribeUrl)}" style="color:#7a6f64;">Darme de baja</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html };
}

// ---------------------------------------------------------------------------
// Los 10 correos (textos del documento de Kasea)
// ---------------------------------------------------------------------------
const TRUST_STD = "Pago seguro · Envío gratuito · 14 días para devoluciones";

export const EMAILS: EmailDef[] = [
  {
    flow: "welcome",
    step: 1,
    name: "Bienvenida a Kasea",
    subject: "Tu próximo diseño favorito está aquí",
    preheader: "Diseño, protección y un poquito de personalidad.",
    header: "banner",
    heading: "¡Qué alegría tenerte aquí!",
    blocks: [
      { t: "gift" },
      { t: "p", text: "En Kasea creemos que tu móvil también forma parte de tu estilo. Por eso creamos fundas con diseños propios, pensadas para quienes quieren algo diferente sin renunciar a proteger su iPhone." },
      { t: "p", text: "Aquí encontrarás:" },
      {
        t: "ul",
        items: [
          "Diseños exclusivos creados por Kasea.",
          "Fundas que combinan estilo y protección.",
          "Protección para los bordes y las cámaras.",
          "La posibilidad de personalizar tu funda con una foto, imagen o texto.",
          "Envío gratuito en tus pedidos.",
        ],
      },
      { t: "p", text: "Porque proteger tu móvil está bien, pero hacerlo con una funda que te encante está todavía mejor." },
      { t: "products", n: 2 },
    ],
    cta: { label: "Descubrir Kasea", url: "/" },
    cta2: { label: "Ver fundas personalizadas", url: "/fundas-personalizadas" },
    trust: "Pago seguro · 14 días para devoluciones",
    ps: "No te conformes con una funda cualquiera. Encuentra la que mejor va contigo.",
  },
  {
    flow: "welcome",
    step: 2,
    name: "Detrás de cada diseño hay una idea",
    subject: "Así nace el estilo Kasea",
    preheader: "Diseños propios creados en España para darle personalidad a tu iPhone.",
    header: "slogan",
    heading: "¿Sabes qué hace especial a una funda?",
    blocks: [
      { t: "p", text: "No es solamente su color o su estampado. Es cómo te hace sentir cada vez que coges el móvil." },
      { t: "p", text: "En Kasea trabajamos nuestros propios diseños en España. Buscamos combinaciones, estampados y estilos que conviertan un accesorio cotidiano en algo especial." },
      { t: "image", src: "/brand/email-editorial.jpg", alt: "Colección de fundas con diseños propios Kasea" },
      { t: "p", text: "No queremos que elijas una funda simplemente porque necesitas proteger tu móvil." },
      { t: "p", text: "<strong>Queremos que la elijas porque te encanta.</strong>" },
      { t: "p", text: "Descubre nuestras colecciones y encuentra un diseño que hable de ti." },
    ],
    cta: { label: "Explorar diseños Kasea", url: "/fundas-sublimacion" },
    cta2: { label: "Crear mi funda", url: "/personalizar" },
    trust: TRUST_STD,
    ps: "Tu móvil te acompaña todos los días. ¿Por qué no darle un poco más de personalidad?",
  },
  {
    flow: "welcome",
    step: 3,
    name: "Mira lo que opinan nuestros clientes",
    subject: "Antes de elegir, mira lo que opinan nuestros clientes",
    preheader: "Descubre las opiniones reales de quienes ya han comprado.",
    header: "slogan",
    heading: "¿Todavía no nos conoces?",
    blocks: [
      { t: "p", text: "Sabemos que comprar en una tienda que todavía no conoces puede generar dudas." },
      { t: "p", text: "Por eso queremos que conozcas Kasea también a través de las experiencias de quienes ya han confiado en nosotros." },
      { t: "p", text: "Hemos preparado una selección de opiniones reales de nuestra tienda." },
      { t: "reviews", n: 3 },
      { t: "p", text: "No queremos decirte que Kasea es especial solamente nosotros. Preferimos que conozcas las experiencias de nuestros clientes." },
    ],
    cta: { label: "Descubrir las opiniones", url: "/#opiniones" },
    cta2: { label: "Ver fundas más populares", url: "/mas-vendido" },
    trust: "Opiniones reales · Pago seguro · Envío gratuito",
    ps: "A veces, encontrar tu próxima funda favorita empieza viendo la experiencia de otra persona.",
  },
  {
    flow: "welcome",
    step: 4,
    name: "Dos fundas, más posibilidades",
    subject: "¿Y si no tuvieras que elegir solo una?",
    preheader: "Consigue un 10 % de descuento en tu segunda funda.",
    header: "slogan",
    heading: "¿Y si pudieras tener más de un estilo?",
    blocks: [
      { t: "p", text: "Hay días de estampados, días de colores y días en los que simplemente te apetece cambiar." },
      { t: "p", text: "En Kasea queremos que puedas elegir sin quedarte con las ganas." },
      {
        t: "box",
        title: "Promoción 1 · Segunda funda −10 %",
        lines: ["Compra tu primera funda y consigue un 10 % de descuento en la segunda.", "Primera funda: 19,99 € · Segunda funda: 17,99 € · <strong>Total: 37,98 €</strong>"],
      },
      { t: "box", title: "Promoción 2 · Tres fundas", lines: ["¿Quieres tres diseños diferentes?", "Compra tres fundas y llévate un <strong>protector de cristal gratis</strong>."] },
      { t: "products", n: 4 },
    ],
    cta: { label: "Elegir mis fundas", url: "/fundas-sublimacion" },
    cta2: { label: "Descubrir colecciones", url: "/fundas" },
    trust: "Envío gratuito · Pago seguro",
    ps: "A veces, elegir una sola es lo más difícil.",
  },
  {
    flow: "welcome",
    step: 5,
    name: "Las dudas antes de comprar",
    subject: "¿Será resistente? ¿Será compatible? Te ayudamos",
    preheader: "Todo lo que necesitas saber sobre tu próxima funda.",
    header: "slogan",
    heading: "Queremos que compres con tranquilidad",
    blocks: [
      { t: "p", text: "Elegir una funda bonita es importante, pero también quieres saber que estás comprando bien." },
      { t: "p", text: "Por eso respondemos a las preguntas más habituales:" },
      { t: "h", text: "¿Protege el móvil?" },
      { t: "p", text: "Nuestras fundas están diseñadas para combinar estética y protección, incluyendo los bordes y las cámaras." },
      { t: "h", text: "¿Cómo sé si es para mi iPhone?" },
      { t: "p", text: "Selecciona el modelo exacto de tu dispositivo antes de añadir la funda al carrito." },
      { t: "h", text: "¿Puedo personalizarla?" },
      { t: "p", text: "¡Sí! Puedes crear una funda con tu propia fotografía, imagen o texto." },
      { t: "h", text: "¿Cuánto cuesta el envío?" },
      { t: "p", text: "El envío es gratuito." },
      { t: "h", text: "¿Y si necesito devolverla?" },
      { t: "p", text: "Dispones de 14 días para realizar una devolución, conforme a las condiciones de la tienda." },
    ],
    cta: { label: "Encontrar mi funda", url: "/fundas-sublimacion" },
    cta2: { label: "Ver fundas personalizadas", url: "/fundas-personalizadas" },
    trust: "Pago seguro · Envío gratuito · Política de devoluciones",
    ps: "Queremos que elijas tu funda con ilusión y compres con tranquilidad.",
  },
  {
    flow: "welcome",
    step: 6,
    name: "Una funda que lleva algo tuyo",
    subject: "Hay fotos que merecen estar siempre contigo",
    preheader: "Una fotografía, una frase o una imagen especial.",
    header: "slogan",
    heading: "Una funda que lleva algo tuyo",
    blocks: [
      { t: "p", text: "Hay fotografías que no queremos perder de vista." },
      { t: "p", text: "Un viaje, una mascota, alguien especial, un recuerdo o simplemente una imagen que nos encanta." },
      { t: "p", text: "Ahora imagina llevarla contigo todos los días." },
      { t: "p", text: "Con las fundas personalizadas Kasea puedes elegir una fotografía, imagen o texto y convertirlo en un diseño para tu iPhone." },
      { t: "p", text: "<strong>Tú eliges la idea. Nosotros nos encargamos de darle forma.</strong>" },
    ],
    cta: { label: "Personalizar mi funda", url: "/personalizar" },
    cta2: { label: "Ver ejemplos de personalización", url: "/fundas-personalizadas" },
    trust: TRUST_STD,
    ps: "No todas las fundas tienen que parecerse. La tuya puede ser única.",
  },
  {
    flow: "welcome",
    step: 7,
    name: "Tu próxima funda favorita te espera",
    subject: "¿Ya has encontrado tu favorita?",
    preheader: "Tu próxima funda puede estar aquí.",
    header: "slogan",
    heading: "Ahora te toca elegir",
    blocks: [
      { t: "p", text: "Durante estos días te hemos enseñado cómo vemos las fundas en Kasea." },
      { t: "p", text: "No como un simple accesorio, sino como una forma de expresar tu estilo y proteger algo que utilizas todos los días." },
      { t: "p", text: "¿Te quedas con un diseño propio de Kasea o prefieres crear uno completamente personalizado?" },
      { t: "p", text: "Recuerda nuestras ventajas:" },
      {
        t: "ul",
        items: ["Diseños propios creados en España.", "Protección de bordes y cámaras.", "Personalización con fotografía, imagen o texto.", "Envío gratuito.", "14 días para devoluciones."],
      },
      { t: "p", text: "Y si quieres aprovechar nuestras promociones:" },
      { t: "ul", items: ["10 % de descuento en la segunda funda.", "Protector de cristal gratis al comprar tres."] },
      { t: "reviews", n: 2 },
      { t: "products", n: 2 },
    ],
    cta: { label: "Descubrir mi próxima funda", url: "/fundas-sublimacion" },
    cta2: { label: "Personalizar ahora", url: "/personalizar" },
    trust: "Opiniones reales · Pago seguro · Envío gratuito",
    ps: "Gracias por descubrir Kasea. Nos encantará acompañarte en tu próxima elección.",
  },
  // ---------------- CARRITO ----------------
  {
    flow: "cart",
    step: 1,
    name: "Tu funda sigue en el carrito (2 h)",
    subject: "Tu funda Kasea sigue esperándote",
    preheader: "Ese diseño que te gustó sigue aquí.",
    header: "slogan",
    heading: "Parece que encontraste algo que te gustó",
    blocks: [
      { t: "p", text: "Tu selección sigue esperándote en Kasea." },
      { t: "cart" },
      { t: "p", text: "¿Por qué elegir Kasea?" },
      { t: "ul", items: ["Diseños propios.", "Protección de bordes y cámaras.", "Envío gratuito.", "Compra segura."] },
    ],
    cta: { label: "Volver a mi carrito", url: "{cart}" },
    cta2: { label: "Seguir explorando", url: "/fundas-sublimacion" },
    trust: "Envío gratuito · Pago seguro",
    ps: "Tu elección no tiene por qué quedarse a medias.",
  },
  {
    flow: "cart",
    step: 2,
    name: "Diseño y protección (24 h)",
    subject: "Diseño sí. Protección también.",
    preheader: "Tu iPhone merece algo más que una funda cualquiera.",
    header: "slogan",
    heading: "Una funda bonita también debe proteger",
    blocks: [
      { t: "p", text: "Cuando eliges una funda, no buscas solamente que quede bonita." },
      { t: "p", text: "También quieres sentir que tu iPhone está bien acompañado." },
      { t: "p", text: "En Kasea cuidamos dos aspectos:" },
      { t: "h", text: "Diseño" },
      { t: "p", text: "Nuestros diseños propios están pensados para darle personalidad a tu móvil." },
      { t: "h", text: "Protección" },
      { t: "p", text: "Las fundas están diseñadas para proteger los bordes y las cámaras en el uso cotidiano." },
      { t: "p", text: "Y además:" },
      { t: "ul", items: ["Envío gratuito.", "Pago seguro.", "14 días para devoluciones.", "Diseños personalizables."] },
      { t: "reviews", n: 2 },
      { t: "cart" },
    ],
    cta: { label: "Recuperar mi pedido", url: "{cart}" },
    cta2: { label: "Conocer Kasea", url: "/" },
    trust: TRUST_STD,
    ps: "Ya has encontrado un diseño que te gusta. Ahora puedes terminar tu elección con tranquilidad.",
  },
  {
    flow: "cart",
    step: 3,
    name: "Último recordatorio con 5 % (48 h)",
    subject: "¿Sigues pensando en esa funda?",
    preheader: "Te dejamos un 5 % para que la termines hoy.",
    header: "slogan",
    heading: "¿Lo dejamos para otro momento?",
    blocks: [
      { t: "p", text: "No queremos llenarte la bandeja de entrada." },
      { t: "p", text: "Solo queríamos recordarte que tu selección de Kasea sigue disponible para que puedas terminar tu compra." },
      { t: "p", text: "Quizá estabas comparando diseños, comprobando el modelo de tu iPhone o simplemente no era el momento." },
      { t: "p", text: "Sea cual sea el motivo, aquí tienes de nuevo tu selección, y un pequeño regalo para terminarla:" },
      { t: "code" },
      { t: "cart" },
      { t: "p", text: "Recuerda:" },
      { t: "ul", items: ["Envío gratuito.", "Diseños propios.", "Protección de bordes y cámaras.", "Pago seguro.", "14 días para devoluciones."] },
    ],
    cta: { label: "Volver a mi pedido", url: "{cart}" },
    cta2: { label: "Descubrir otros diseños", url: "/fundas-sublimacion" },
    trust: TRUST_STD,
    ps: "Si todavía no lo tienes claro, puedes volver a explorar nuestra colección. Queremos que elijas algo que realmente te encante.",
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
    cartCode: step === 3 && flow === "cart" ? { code: "CARRITO-PRUEBA", until: fmtUntil(new Date(Date.now() + 48 * 3600_000)) } : null,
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
    for (const f of ["welcome", "cart"] as Flow[]) {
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
