// ============================================================================
// Correo de confirmación de pedido — Resend vía API REST (sin SDK).
// Solo servidor (usa process.env). Degrada con elegancia si falta la API key.
// ============================================================================
import { HOME_DELIVERY_LABEL } from "@/lib/pricing";

export interface OrderEmailItem {
  title: string;
  quantity: number;
  unit_price_cents: number;
  attributes?: Array<{ key: string; value: string }>;
}

export interface OrderEmailData {
  to: string;
  customerName?: string | null;
  items: OrderEmailItem[];
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  address?: Record<string, unknown> | null;
  paymentPending?: boolean;
  /** Texto del código de descuento usado (si lo hay). */
  discountNote?: string | null;
}

function euros(cents: number, currency = "EUR"): string {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

function discountRow(note?: string | null): string {
  if (!note) return "";
  return `<tr><td colspan="2" style="padding:8px 0;color:#2e7d32;font-size:13px;">${escapeHtml(note)}</td></tr>`;
}

function buildHtml(data: OrderEmailData): string {
  const rows = data.items
    .map((it) => {
      const attrs = (it.attributes ?? [])
        .filter((a) => !a.value.startsWith("http"))
        .map((a) => `${escapeHtml(a.key)}: ${escapeHtml(a.value)}`)
        .join(" · ");
      return `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #eee;">
            ${escapeHtml(it.title)} × ${it.quantity}
            ${attrs ? `<br><span style="color:#888;font-size:12px">${attrs}</span>` : ""}
          </td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;">
            ${euros(it.unit_price_cents * it.quantity, data.currency)}
          </td>
        </tr>`;
    })
    .join("");

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">
   <h1 style="font-size:22px;">¡Gracias por tu pedido${data.customerName ? `, ${escapeHtml(data.customerName)}` : ""}!</h1>
<p style="color:#555;">
  ${
    data.paymentPending
      ? "Hemos recibido correctamente tu pedido. El pago se realizará en tienda al recogerlo."
      : "Hemos recibido tu pago y estamos preparando tu pedido. Aquí tienes el resumen:"
  }
</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      ${rows}
      ${discountRow(data.discountNote)}
      <tr><td style="padding:8px 0;color:#555;">Subtotal</td><td style="padding:8px 0;text-align:right;">${euros(data.subtotalCents, data.currency)}</td></tr>
      <tr><td style="padding:4px 0;color:#555;">Envío</td><td style="padding:4px 0;text-align:right;">${data.shippingCents === 0 ? "Gratis" : euros(data.shippingCents, data.currency)}</td></tr>
      <tr><td style="padding:8px 0;font-weight:bold;">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;">${euros(data.totalCents, data.currency)}</td></tr>
    </table>
    <p style="color:#888;font-size:12px;margin-top:24px;">Kasea Store · Fundas premium para iPhone</p>
  </div>`;
}

// Envío genérico por Resend. No lanza: si falla, solo lo registra.
async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "Kasea Store <onboarding@resend.dev>";
  if (!key) {
    console.warn("[email] RESEND_API_KEY no configurada; se omite el correo.");
    return;
  }
  if (!to) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!res.ok) {
      console.error("[email] Resend respondió con error:", res.status, await res.text());
    }
  } catch (err) {
    console.error("[email] Error enviando el correo:", err);
  }
}

/** Correo de confirmación al CLIENTE. */
export async function sendOrderConfirmationEmail(data: OrderEmailData): Promise<void> {
  let html = buildHtml(data);
  // Abajo del todo y en pequeño: opción de no recibir ofertas (obligatorio por ley).
  try {
    const { signEmail, siteUrl } = await import("@/lib/cart-reminder.server");
    const email = String(data.to ?? "").trim().toLowerCase();
    const url = `${siteUrl()}/recuperar/baja?e=${encodeURIComponent(email)}&k=${await signEmail(email)}`;
    const footer = '<p style="color:#888;font-size:12px;margin-top:24px;">Kasea Store · Fundas premium para iPhone</p>';
    html = html.replace(
      footer,
      `${footer}\n    <p style="color:#aaa;font-size:10px;line-height:1.5;margin-top:8px;">De vez en cuando te enviaremos novedades y ofertas de fundas parecidas a tu compra. Si no quieres recibirlas, <a href="${escapeHtml(url)}" style="color:#999;">pulsa aquí</a>.</p>`,
    );
  } catch {
    /* sin enlace: el correo sale igual */
  }
  await sendEmail(data.to, "Confirmación de tu pedido — Kasea Store", html);
}

// ---- Aviso al ADMINISTRADOR de nueva orden (con diseño si es personalizada) ----
export interface AdminOrderDesign {
  model?: string | null;
  text?: string | null;
  font?: string | null;
  color?: string | null;
  previewUrl?: string | null;
}
export interface AdminOrderItem extends OrderEmailItem {
  design?: AdminOrderDesign | null;
  /** Handle del producto (para poner su foto en el aviso a la tienda). */
  handle?: string | null;
  /** Foto del producto (se rellena sola al enviar el aviso). */
  imageUrl?: string | null;
}
export interface AdminOrderEmailData {
  to: string;
  customerName?: string | null;
  customerEmail?: string | null;
  phone?: string | null;
  deliveryMethod: "delivery" | "pickup" | "nacex_point";
  address?: Record<string, unknown> | null;
  paymentNote?: string | null;
  discountNote?: string | null;
  items: AdminOrderItem[];
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
}

function addressLine(address?: Record<string, unknown> | null): string {
  if (!address) return "";
  const a = (address.address ?? address) as Record<string, unknown>;
  return [a.line1, a.line2, a.postal_code, a.city, a.country].filter(Boolean).map(String).join(", ");
}

function buildAdminHtml(data: AdminOrderEmailData): string {
  const rows = data.items
    .map((it) => {
const design = it.design
  ? `<div style="margin-top:6px;padding:12px;border:1px solid #eee;border-radius:6px;background:#faf8f5;font-size:12px;">
       <strong>Diseño personalizado</strong><br>
       ${
         it.design.previewUrl
           ? `<div style="margin:10px 0;text-align:center;">
                <img
                  src="${escapeHtml(it.design.previewUrl)}"
                  alt="Diseño personalizado"
                  style="display:block;max-width:220px;width:100%;height:auto;margin:0 auto;border:1px solid #ddd;border-radius:4px;"
                >
              </div>`
           : ""
       }
       Modelo: ${escapeHtml(it.design.model || "—")}<br>
       Texto: ${escapeHtml(it.design.text || "—")}<br>
       Fuente: ${escapeHtml(it.design.font || "—")} · Color: ${escapeHtml(it.design.color || "—")}<br>
       ${
         it.design.previewUrl
           ? `<div style="margin-top:8px;">
                <a href="${escapeHtml(it.design.previewUrl)}">Ver/descargar diseño</a>
              </div>`
           : ""
       }
     </div>`
  : "";
      // Datos para prepararlo: modelo, normal/MagSafe, diseño a juego…
      const details = (it.attributes ?? [])
        .filter((a) => a.key !== "Marca" && String(a.value ?? "").trim())
        .map((a) => {
          const label = a.key === "Tipo" ? "Funda" : a.key;
          return `<div style="font-size:13px;color:#333;margin-top:2px;"><span style="color:#888;">${escapeHtml(label)}:</span> <strong>${escapeHtml(a.value)}</strong></div>`;
        })
        .join("");
      const photo =
        !it.design && it.imageUrl
          ? `<td width="84" valign="top" style="width:84px;padding:0 12px 0 0;"><img src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.title)}" width="72" style="display:block;width:72px;height:auto;border:1px solid #eee;border-radius:6px;background:#fff;"></td>`
          : "";
      return `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #eee;">
            <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>${photo}<td valign="top">
            <strong>${escapeHtml(it.title)}</strong> × ${it.quantity}${details}
            </td></tr></table>${design}
          </td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;vertical-align:top;">
            ${euros(it.unit_price_cents * it.quantity, data.currency)}
          </td>
        </tr>`;
    })
    .join("");

  const entrega =
  data.deliveryMethod === "pickup"
    ? "Recoger en tienda"
    : data.deliveryMethod === "nacex_point"
      ? `Recogida en punto${
          addressLine(data.address)
            ? `<br><strong>Código postal / zona:</strong> ${escapeHtml(addressLine(data.address))}`
            : ""
        }`
      : `${HOME_DELIVERY_LABEL}${
          addressLine(data.address)
            ? `<br>${escapeHtml(addressLine(data.address))}`
            : ""
        }`;
  return `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
    <h1 style="font-size:20px;">Nueva orden recibida</h1>
    <p style="color:#555;margin:0 0 12px;">
      <strong>Cliente:</strong> ${escapeHtml(data.customerName || "—")}
      ${data.customerEmail ? ` · ${escapeHtml(data.customerEmail)}` : ""}
      ${data.phone ? ` · ${escapeHtml(data.phone)}` : ""}<br>
      <strong>Entrega:</strong> ${entrega}
      ${data.paymentNote ? `<br><strong style="color:#b45309;">${escapeHtml(data.paymentNote)}</strong>` : ""}
      ${data.discountNote ? `<br><strong style="color:#2e7d32;">${escapeHtml(data.discountNote)}</strong>` : ""}
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      ${rows}
      <tr><td style="padding:8px 0;color:#555;">Subtotal</td><td style="padding:8px 0;text-align:right;">${euros(data.subtotalCents, data.currency)}</td></tr>
      <tr><td style="padding:4px 0;color:#555;">Envío</td><td style="padding:4px 0;text-align:right;">${data.shippingCents === 0 ? "Gratis" : euros(data.shippingCents, data.currency)}</td></tr>
      <tr><td style="padding:8px 0;font-weight:bold;">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;">${euros(data.totalCents, data.currency)}</td></tr>
    </table>
    <p style="color:#888;font-size:12px;margin-top:20px;">Gestiona el pedido en tu panel de administración.</p>
  </div>`;
}

/**
 * Pone la foto de cada producto (no personalizado) en el aviso a la tienda.
 * Anillos y fundas de AirPods a juego: la foto con ese diseño.
 * Si algo falla, el aviso sale igual, sin fotos.
 */
async function addProductPhotos(items: AdminOrderItem[]): Promise<void> {
  try {
    const need = items.filter((i) => !i.design && !i.imageUrl && i.handle);
    if (!need.length) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const site = (process.env.SITE_URL || "https://kasea.es").replace(/\/$/, "");
    const abs = (u?: string | null) => (!u ? null : u.startsWith("http") ? u : `${site}${u.startsWith("/") ? "" : "/"}${u}`);
    const firstImg = (p: any) =>
      abs([...(p?.product_images ?? [])].sort((a: any, b: any) => a.position - b.position)[0]?.url ?? null);

    const handles = [...new Set(need.map((i) => String(i.handle)))];
    const { data: prods } = await db.from("products").select("handle, product_images(url, position)").in("handle", handles);
    const byHandle = new Map<string, string | null>(((prods ?? []) as any[]).map((p) => [p.handle, firstImg(p)]));

    // Accesorios a juego: la funda del diseño guarda la foto del anillo / AirPods.
    const designOf = (i: AdminOrderItem) => i.attributes?.find((a) => a.key === "Diseño")?.value;
    const comboHandles = ["anillo-magsafe", "funda-airpods"];
    const designTitles = [
      ...new Set(need.filter((i) => comboHandles.includes(String(i.handle)) && designOf(i)).map((i) => designOf(i)!)),
    ];
    const byDesign = new Map<string, { ring: string | null; airpods: string | null }>();
    if (designTitles.length) {
      const { data: cases } = await db.from("products").select("title, ring_image_url, airpods_image_url").in("title", designTitles);
      for (const c of (cases ?? []) as any[]) byDesign.set(c.title, { ring: abs(c.ring_image_url), airpods: abs(c.airpods_image_url) });
    }

    for (const i of need) {
      const d = designOf(i);
      const combo = d ? byDesign.get(d) : undefined;
      const comboImg = i.handle === "anillo-magsafe" ? combo?.ring : i.handle === "funda-airpods" ? combo?.airpods : null;
      i.imageUrl = comboImg || byHandle.get(String(i.handle)) || null;
    }
  } catch (err) {
    console.error("[aviso tienda] fotos de producto:", err);
  }
}

/** Aviso al ADMINISTRADOR de una nueva orden. */
export async function sendAdminOrderNotification(data: AdminOrderEmailData): Promise<void> {
  await addProductPhotos(data.items);
  const custom = data.items.some((i) => i.design);
  const subject = custom ? "Nueva orden (con diseño personalizado) — Kasea" : "Nueva orden — Kasea Store";
  await sendEmail(data.to, subject, buildAdminHtml(data));
}

// ---- Aviso al CLIENTE de un cambio de estado (enviado / entregado) ----
export interface OrderStatusEmailData {
  to: string;
  customerName?: string | null;
  status: "fulfilled" | "delivered";
  items: OrderEmailItem[];
  currency: string;
  totalCents: number;
  /** Seguimiento del paquete (solo en "enviado"). */
  trackingNumber?: string | null;
  trackingUrl?: string | null;
}

function buildStatusHtml(data: OrderStatusEmailData): string {
  const shipped = data.status === "fulfilled";
  const heading = shipped ? "¡Tu pedido va en camino!" : "¡Tu pedido ha sido entregado!";
  const message = shipped
    ? "Hemos preparado y enviado tu pedido. Pronto lo tendrás contigo."
    : "Nos consta que tu pedido ya ha sido entregado. Esperamos que disfrutes tu funda Kasea.";
  const rows = data.items
    .map((it) => {
      const attrs = (it.attributes ?? [])
        .filter((a) => !a.value.startsWith("http"))
        .map((a) => `${escapeHtml(a.key)}: ${escapeHtml(a.value)}`)
        .join(" · ");
      return `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #eee;">
            ${escapeHtml(it.title)} × ${it.quantity}
            ${attrs ? `<br><span style="color:#888;font-size:12px">${attrs}</span>` : ""}
          </td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;">
            ${euros(it.unit_price_cents * it.quantity, data.currency)}
          </td>
        </tr>`;
    })
    .join("");

  if (shipped) return buildShippedHtml(data, rows);

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">
    <h1 style="font-size:22px;">${heading}</h1>
    <p style="color:#555;">${data.customerName ? `${escapeHtml(data.customerName)}, ` : ""}${message}</p>
    ${
      shipped && data.trackingUrl
        ? `<div style="margin:20px 0;padding:16px;border:1px solid #eee;border-radius:8px;text-align:center;">
             <p style="margin:0 0 4px;color:#555;font-size:13px;">Lo lleva <strong>MRW</strong>. Nº de envío:</p>
             <p style="margin:0 0 14px;font-size:16px;font-weight:bold;letter-spacing:1px;">${escapeHtml(data.trackingNumber ?? "")}</p>
             <a href="${escapeHtml(data.trackingUrl)}" style="display:inline-block;background:#2b211b;color:#fff;text-decoration:none;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:13px 26px;border-radius:2px;">Seguir mi paquete</a>
           </div>`
        : ""
    }
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      ${rows}
      <tr><td style="padding:8px 0;font-weight:bold;">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;">${euros(data.totalCents, data.currency)}</td></tr>
    </table>
    <p style="color:#888;font-size:12px;margin-top:24px;">Kasea Store · Fundas premium para iPhone</p>
  </div>`;
}

/** "¡Tu pedido ya está en camino!" — con el estilo de Kasea y el seguimiento de MRW. */
function buildShippedHtml(data: OrderStatusEmailData, rows: string): string {
  const site = (process.env.SITE_URL || "https://kasea.es").replace(/\/$/, "");
  const first = (data.customerName ?? "").trim().split(/\s+/)[0];
  const S = "Helvetica,Arial,sans-serif";
  const G = "Georgia,'Times New Roman',serif";
  const step = (label: string, on: boolean) =>
    `<td align="center" style="font-family:${S};font-size:11px;color:#7a6f64;"><div style="width:14px;height:14px;border-radius:7px;margin:0 auto 6px;background:${on ? "#b8975a" : "#e5dccd"};"></div>${label}</td>`;
  const tracking = data.trackingNumber
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;"><tr><td style="background:#ffffff;border:1px solid #e5dccd;padding:18px;">
<p style="margin:0 0 10px;font-family:${S};font-size:11px;letter-spacing:2px;color:#7a6f64;text-transform:uppercase;">Enviado con <span style="display:inline-block;background:#e30613;color:#ffffff;font-weight:bold;font-style:italic;padding:2px 8px;letter-spacing:1px;">MRW</span></p>
<p style="margin:0 0 4px;font-family:${S};font-size:11px;letter-spacing:2px;color:#7a6f64;text-transform:uppercase;">Número de envío</p>
<p style="margin:0;font-family:'Courier New',monospace;font-size:22px;font-weight:bold;letter-spacing:2px;color:#1a1a1a;">${escapeHtml(data.trackingNumber)}</p>
</td></tr></table>
${
  data.trackingUrl
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 10px;"><tr><td align="center" bgcolor="#000000"><a href="${escapeHtml(data.trackingUrl)}" style="display:block;padding:16px 10px;font-family:${S};font-size:12px;letter-spacing:3px;color:#fbf7f1;text-decoration:none;text-transform:uppercase;">Seguir mi envío</a></td></tr></table>`
    : ""
}
<p style="margin:0 0 18px;text-align:center;font-family:${S};font-size:12px;line-height:1.5;color:#7a6f64;">Si el botón no funciona, entra en mrw.es, pulsa «¿Dónde está mi envío?» y escribe tu número de envío.</p>`
    : "";
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3eee6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3eee6;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fbf7f1;">
<tr><td align="center" style="padding:24px 0 6px;"><img src="${site}/brand/kasea-logo-email.png" alt="Kasea" width="140" style="display:block;width:140px;height:auto;border:0;"></td></tr>
<tr><td align="center" style="padding:0 0 18px;font-family:${S};font-size:11px;letter-spacing:4px;color:#b8975a;">ESTILO QUE TE PROTEGE</td></tr>
<tr><td style="padding:0 30px;"><div style="height:1px;line-height:1px;background:#e5dccd;">&nbsp;</div></td></tr>
<tr><td style="padding:26px 30px 10px;">
<p style="margin:0 0 8px;font-family:${S};font-size:15px;color:#333;">${first ? `Hola, ${escapeHtml(first)}:` : "Hola:"}</p>
<h1 style="margin:0 0 14px;font-family:${G};font-size:28px;line-height:1.2;font-weight:normal;color:#1a1a1a;">¡Tu pedido ya está en camino!</h1>
<p style="margin:0 0 16px;font-family:${S};font-size:15px;line-height:1.6;color:#333;">Hemos preparado tu pedido con mucho cariño y ya va hacia ti. Normalmente llega en <strong>24-48 horas</strong> laborables.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px;"><tr>${step("Pedido", true)}${step("Preparado", true)}${step("Enviado", true)}${step("Entregado", false)}</tr></table>
${tracking}
<table style="width:100%;border-collapse:collapse;font-family:${S};font-size:14px;color:#1a1a1a;">
  ${rows}
  <tr><td style="padding:8px 0;font-weight:bold;">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;">${euros(data.totalCents, data.currency)}</td></tr>
</table>
<p style="margin:18px 0 0;font-family:${S};font-size:14px;line-height:1.6;color:#333;">¿Alguna duda con tu envío? <a href="https://wa.me/34711278306" style="color:#1a1a1a;">Escríbenos por WhatsApp</a> y te ayudamos.</p>
</td></tr>
<tr><td style="padding:18px 30px 26px;text-align:center;font-family:${S};font-size:11px;line-height:1.7;color:#9a9086;">Kasea Store · Burjassot (Valencia) · <a href="https://www.instagram.com/kasea.store/" style="color:#7a6f64;">Instagram @kasea.store</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** Correo al CLIENTE cuando su pedido pasa a "enviado" o "entregado". */
export async function sendOrderStatusEmail(data: OrderStatusEmailData): Promise<void> {
  const subject =
    data.status === "fulfilled"
      ? "¡Tu pedido ya está en camino! — Kasea Store"
      : "Tu pedido ha sido entregado — Kasea Store";
  await sendEmail(data.to, subject, buildStatusHtml(data));
}

// ---- Recordatorio de pedido a medias (carrito abandonado) ----
export interface CartReminderItem {
  title: string;
  quantity: number;
  unit_price_cents: number;
  imageUrl?: string | null;
  model?: string | null;
}
export interface CartReminderEmailData {
  to: string;
  customerName?: string | null;
  items: CartReminderItem[];
  currency: string;
  recoverUrl: string;
  unsubscribeUrl: string;
}

function buildCartReminderHtml(d: CartReminderEmailData): string {
  const first = (d.customerName ?? "").trim().split(/\s+/)[0];
  const rows = d.items
    .map(
      (it) => `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #eee;width:72px;vertical-align:middle;">
            ${
              it.imageUrl
                ? `<img src="${escapeHtml(it.imageUrl)}" alt="" width="60" style="display:block;width:60px;height:auto;border-radius:6px;background:#fff;">`
                : ""
            }
          </td>
          <td style="padding:12px 8px;border-bottom:1px solid #eee;vertical-align:middle;font-size:14px;">
            ${escapeHtml(it.title)}${it.quantity > 1 ? ` × ${it.quantity}` : ""}
            ${it.model ? `<br><span style="color:#888;font-size:12px">${escapeHtml(it.model)}</span>` : ""}
          </td>
          <td style="padding:12px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;vertical-align:middle;font-size:14px;">
            ${euros(it.unit_price_cents * it.quantity, d.currency)}
          </td>
        </tr>`,
    )
    .join("");

  return `
  <div style="background:#f7f3ec;padding:24px 12px;">
    <div style="font-family:Georgia,'Times New Roman',serif;max-width:520px;margin:0 auto;background:#fffdf9;color:#2b211b;padding:32px 28px;border-radius:8px;">
      <p style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#a8843f;text-align:center;">Kasea Store</p>
      <h1 style="margin:0 0 12px;font-size:26px;font-weight:normal;text-align:center;">${first ? `${escapeHtml(first)}, tu` : "Tu"} pedido se quedó a medias</h1>
      <p style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#5c4f45;text-align:center;">
        Te guardamos tu selección para que puedas terminarla cuando quieras.
      </p>
      <table style="width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:#2b211b;">
        ${rows}
      </table>
      <div style="text-align:center;margin:28px 0 8px;">
        <a href="${escapeHtml(d.recoverUrl)}" style="display:inline-block;background:#2b211b;color:#fffdf9;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:15px 30px;border-radius:2px;">Terminar mi pedido</a>
      </div>
      <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#5c4f45;text-align:center;">
        ¿Tienes alguna duda con el modelo o el diseño? Escríbenos y te ayudamos.
      </p>
    </div>
    <p style="max-width:520px;margin:16px auto 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#9a8c80;text-align:center;">
      Kasea Store · Fundas para iPhone · Te escribimos porque empezaste un pedido en kasea.es.<br>
      <a href="${escapeHtml(d.unsubscribeUrl)}" style="color:#9a8c80;">No quiero más avisos</a>
    </p>
  </div>`;
}

/** Recordatorio al cliente que dejó el pago a medias. */
export async function sendCartReminderEmail(d: CartReminderEmailData): Promise<void> {
  const first = (d.customerName ?? "").trim().split(/\s+/)[0];
  const subject = first ? `${first}, tu pedido se quedó a medias` : "Tu pedido se quedó a medias";
  await sendEmail(d.to, subject, buildCartReminderHtml(d));
}


// ---- Petición de opinión al cliente (unos días después del envío) ----
export interface ReviewRequestEmailData {
  to: string;
  customerName?: string | null;
  items: Array<{ title: string; imageUrl?: string | null }>;
  reviewUrl: string;
  /** Se manda al marcar el pedido como entregado. */
  delivered?: boolean;
}

function buildReviewRequestHtml(d: ReviewRequestEmailData): string {
  const first = (d.customerName ?? "").trim().split(/\s+/)[0];
  const stars = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<a href="${escapeHtml(`${d.reviewUrl}&r=${n}`)}" style="text-decoration:none;font-size:34px;line-height:1;color:#c9a24a;padding:0 3px;">&#9733;</a>`,
    )
    .join("");
  const rows = d.items
    .slice(0, 4)
    .map(
      (it) => `
        <tr>
          <td style="padding:10px 0;width:64px;vertical-align:middle;">
            ${it.imageUrl ? `<img src="${escapeHtml(it.imageUrl)}" alt="" width="52" style="display:block;width:52px;height:auto;border-radius:6px;background:#fff;">` : ""}
          </td>
          <td style="padding:10px 8px;vertical-align:middle;font-size:14px;">${escapeHtml(it.title)}</td>
        </tr>`,
    )
    .join("");
  return `
  <div style="background:#f7f3ec;padding:24px 12px;">
    <div style="font-family:Georgia,'Times New Roman',serif;max-width:520px;margin:0 auto;background:#fffdf9;color:#2b211b;padding:32px 28px;border-radius:8px;">
      <p style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#a8843f;text-align:center;">Kasea Store</p>
      ${d.delivered ? `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#2e7d32;text-align:center;">&#10004; Tu pedido ya está entregado</p>` : ""}
      <h1 style="margin:0 0 12px;font-size:26px;font-weight:normal;text-align:center;">${first ? `${escapeHtml(first)}, ¿qué` : "¿Qué"} te ha parecido tu funda?</h1>
      <p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#5c4f45;text-align:center;">
        Somos una tienda pequeña y cada funda la hacemos nosotros. Tu opinión nos ayuda muchísimo y ayuda a otras personas a elegir.
      </p>
      <table style="width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:#2b211b;margin:0 auto 8px;">${rows}</table>
      <p style="margin:18px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#5c4f45;text-align:center;">Toca las estrellas:</p>
      <div style="text-align:center;margin:0 0 18px;">${stars}</div>
      <div style="text-align:center;margin:8px 0;">
        <a href="${escapeHtml(d.reviewUrl)}" style="display:inline-block;background:#2b211b;color:#fffdf9;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:15px 30px;border-radius:2px;">Dejar mi opinión</a>
      </div>
      <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#5c4f45;text-align:center;">
        Si puedes, sube una foto con tu funda puesta. ¡Nos encanta verlas!
      </p>
    </div>
    <p style="max-width:520px;margin:16px auto 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#9a8c80;text-align:center;">
      Kasea Store · Fundas para iPhone · Te escribimos porque hiciste un pedido en kasea.es.
    </p>
  </div>`;
}

/** Correo al cliente pidiéndole su opinión. */
export async function sendReviewRequestEmail(d: ReviewRequestEmailData): Promise<void> {
  const first = (d.customerName ?? "").trim().split(/\s+/)[0];
  const subject = first ? `${first}, ¿qué te ha parecido tu funda?` : "¿Qué te ha parecido tu funda?";
  await sendEmail(d.to, subject, buildReviewRequestHtml(d));
}

// ---- Aviso al ADMIN: opinión nueva por revisar ----
export interface AdminNewReviewEmailData {
  to: string;
  reviews: Array<{ author: string; rating: number; body: string; product: string }>;
  panelUrl: string;
}

/** Aviso al administrador de que ha llegado una opinión (pendiente de publicar). */
export async function sendAdminNewReviewEmail(d: AdminNewReviewEmailData): Promise<void> {
  const rows = d.reviews
    .map(
      (r) => `
      <div style="padding:12px 0;border-bottom:1px solid #eee;">
        <div style="color:#c9a24a;font-size:16px;">${"&#9733;".repeat(r.rating)}<span style="color:#ddd;">${"&#9733;".repeat(5 - r.rating)}</span></div>
        <div style="font-size:13px;color:#555;margin:2px 0 6px;"><strong>${escapeHtml(r.author)}</strong> · ${escapeHtml(r.product)}</div>
        <div style="font-size:14px;">${escapeHtml(r.body || "(sin comentario)")}</div>
      </div>`,
    )
    .join("");
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">
    <h1 style="font-size:20px;">Nueva opinión por revisar</h1>
    <p style="color:#555;">No sale en la web hasta que la publiques.</p>
    ${rows}
    <p style="margin-top:20px;"><a href="${escapeHtml(d.panelUrl)}" style="display:inline-block;background:#2b211b;color:#fff;text-decoration:none;font-size:13px;padding:12px 22px;border-radius:2px;">Revisar en el panel</a></p>
  </div>`;
  const low = d.reviews.some((r) => r.rating <= 3);
  await sendEmail(d.to, low ? "Opinión nueva por revisar (atención: nota baja) — Kasea" : "Opinión nueva por revisar — Kasea", html);
}

// ---- Premio de la ruleta (bienvenida a las novedades) ----
export interface WheelPrizeEmailData {
  to: string;
  code: string;
  prize: string;
  isDiscount: boolean;
  expires: Date;
  shopUrl: string;
  whatsappUrl: string;
  unsubscribeUrl: string;
}

/** Correo con el premio de la ruleta y su código. */
export async function sendWheelPrizeEmail(d: WheelPrizeEmailData): Promise<void> {
  const when = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    ...(d.isDiscount ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "long" }),
  }).format(d.expires);
  const how = d.isDiscount
    ? `Escríbelo al pagar, en "Código de descuento". <strong>Caduca hoy a las ${escapeHtml(when)}</strong> y sirve para un solo pedido.`
    : `Haz tu pedido y escríbenos por WhatsApp con este código: te añadimos tu regalo en el mismo paquete. Válido hasta el ${escapeHtml(when)}.`;
  const cta = d.isDiscount
    ? `<a href="${escapeHtml(d.shopUrl)}" style="display:inline-block;background:#2b211b;color:#fffdf9;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:15px 30px;border-radius:2px;">Usar mi descuento</a>`
    : `<a href="${escapeHtml(d.whatsappUrl)}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:15px 30px;border-radius:2px;">Pedir mi regalo por WhatsApp</a>`;
  const html = `
  <div style="background:#f7f3ec;padding:24px 12px;">
    <div style="font-family:Georgia,'Times New Roman',serif;max-width:520px;margin:0 auto;background:#fffdf9;color:#2b211b;padding:36px 28px;border-radius:8px;text-align:center;">
      <p style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#a8843f;">Kasea Store</p>
      <h1 style="margin:0 0 8px;font-size:26px;font-weight:normal;">¡Te ha tocado!</h1>
      <p style="margin:0 0 20px;font-size:22px;color:#a8843f;">${escapeHtml(d.prize)}</p>
      <div style="display:inline-block;border:2px dashed #c9a24a;padding:14px 26px;margin:0 0 10px;">
        <span style="font-family:'Courier New',monospace;font-size:24px;letter-spacing:3px;font-weight:bold;color:#2b211b;">${escapeHtml(d.code)}</span>
      </div>
      <p style="margin:0 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#5c4f45;">${how}</p>
      ${cta}
      <p style="margin:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#5c4f45;">
        Gracias por apuntarte. Te escribiremos de vez en cuando con diseños nuevos y ofertas. Nada de spam.
      </p>
    </div>
    <p style="max-width:520px;margin:16px auto 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#9a8c80;text-align:center;">
      Recibes este correo porque has jugado a la ruleta de kasea.es y aceptaste recibir novedades.
      <a href="${escapeHtml(d.unsubscribeUrl)}" style="color:#9a8c80;">Darme de baja</a>
    </p>
  </div>`;
  await sendEmail(d.to, `Te ha tocado: ${d.prize} · Kasea`, html);
}
