// ============================================================================
// Reglas de precio compartidas por la web (navegador) y el servidor.
//
// El navegador las usa solo para MOSTRAR el precio; el importe que se cobra lo
// vuelve a calcular el servidor (checkout.functions.ts) con estas mismas reglas.
// ============================================================================

/** Recogida en punto NACEX. Desactivada: pon `true` para volver a mostrarla. */
export const NACEX_POINT_ENABLED: boolean = false;

/** Nombre del envío a domicilio que ve el cliente (web, Stripe y correos). */
export const HOME_DELIVERY_LABEL = "Envío a domicilio · 24/48 h";

// ---------------------------------------------------------------------------
// Promoción de fundas
//   - Si el pedido lleva al menos UNA funda, el envío es gratis.
//   - La SEGUNDA funda tiene un descuento (MULTI_CASE_DISCOUNT_PERCENT).
//     Solo UNA funda lleva descuento: la más cara se cobra entera, la más
//     barata de las demás con el descuento, y la 3.ª y siguientes a precio normal.
//   - Los demás productos (accesorios) pagan envío si no van con una funda.
// ---------------------------------------------------------------------------

/**
 * Descuento (%) de la segunda funda (solo una unidad por pedido).
 * 0 = promoción APAGADA.
 */
export const MULTI_CASE_DISCOUNT_PERCENT: number = 10;

/** ¿Está activa la promoción de la 2.ª funda? */
export const MULTI_CASE_PROMO_ON = MULTI_CASE_DISCOUNT_PERCENT > 0;

/**
 * Regalo por volumen: con este número de fundas (o más), UN protector de
 * pantalla va gratis. 0 = regalo APAGADO.
 */
export const GIFT_MIN_CASES: number = 3;

/** Atributo con el que se marca en el carrito el protector añadido como regalo. */
export const GIFT_ATTR_KEY = "Regalo";
export const GIFT_ATTR_VALUE = "3 fundas";

/** ¿Es el protector de PANTALLA (el del regalo)? No vale el de cámara. */
export function isScreenProtector(tags?: string[] | null, title?: string | null): boolean {
  const t = (tags ?? []).map((x) => String(x).trim().toLowerCase());
  return t.includes("protectores") && String(title ?? "").toLowerCase().includes("pantalla");
}

/** Etiquetas de accesorios: un producto con alguna de ellas NO es una funda. */
export const ACCESSORY_TAGS = ["accesorios", "colgantes", "protectores", "cargadores", "otros", "anillos", "airpods"];

/** ¿Es una funda? (todo lo que no es accesorio; la personalizada siempre lo es). */
export function isCaseProduct(tags?: string[] | null, opts?: { custom?: boolean }): boolean {
  if (opts?.custom) return true;
  const t = (tags ?? []).map((x) => String(x).trim().toLowerCase());
  return !t.some((x) => ACCESSORY_TAGS.includes(x));
}

export interface PromoLine {
  unitCents: number;
  quantity: number;
  isCase: boolean;
  /** Protector de pantalla: puede ir gratis con GIFT_MIN_CASES fundas. */
  isGift?: boolean;
}

/**
 * Reparte cada línea en unidades a precio completo y unidades con descuento.
 * Solo UNA unidad lleva el descuento de la 2.ª funda: la funda más cara va
 * entera y, de las demás, la más barata con el descuento. El resto de fundas
 * (3.ª y siguientes) y los accesorios, a precio completo.
 */
export function splitMultiCaseDiscount(
  lines: PromoLine[],
): Array<{ fullQty: number; discountedQty: number; freeQty: number }> {
  const result = lines.map((l) => ({ fullQty: l.quantity, discountedQty: 0, freeQty: 0 }));
  // Regalo: con GIFT_MIN_CASES fundas o más, UNA unidad de protector de pantalla gratis.
  const caseUnits = lines.reduce((n, l) => n + (l.isCase ? Math.max(0, l.quantity) : 0), 0);
  if (GIFT_MIN_CASES > 0 && caseUnits >= GIFT_MIN_CASES) {
    const giftIndex = lines.findIndex((l) => l.isGift && !l.isCase && l.quantity > 0);
    if (giftIndex !== -1) result[giftIndex] = { fullQty: lines[giftIndex].quantity - 1, discountedQty: 0, freeQty: 1 };
  }
  if (!MULTI_CASE_PROMO_ON) return result;
  let fullIndex = -1;
  lines.forEach((l, i) => {
    if (!l.isCase || l.quantity <= 0) return;
    if (fullIndex === -1 || l.unitCents > lines[fullIndex].unitCents) fullIndex = i;
  });
  if (fullIndex === -1) return result;
  let discIndex = -1;
  lines.forEach((l, i) => {
    if (!l.isCase || l.quantity <= 0) return;
    const remaining = i === fullIndex ? l.quantity - 1 : l.quantity;
    if (remaining <= 0) return;
    if (discIndex === -1 || l.unitCents < lines[discIndex].unitCents) discIndex = i;
  });
  if (discIndex !== -1) {
    result[discIndex] = { fullQty: lines[discIndex].quantity - 1, discountedQty: 1, freeQty: 0 };
  }
  return result;
}

/** Total en céntimos de una lista de líneas, con la promoción de fundas aplicada. */
export function promoTotals(lines: PromoLine[]): {
  originalCents: number;
  totalCents: number;
  promoCents: number;
  giftCents: number;
  caseCount: number;
} {
  const split = splitMultiCaseDiscount(lines);
  let originalCents = 0;
  let totalCents = 0;
  let caseCount = 0;
  let giftCents = 0;
  lines.forEach((l, i) => {
    originalCents += l.unitCents * l.quantity;
    giftCents += l.unitCents * split[i].freeQty;
    totalCents +=
      l.unitCents * split[i].fullQty +
      applyPercentDiscount(l.unitCents, MULTI_CASE_DISCOUNT_PERCENT) * split[i].discountedQty;
    if (l.isCase) caseCount += l.quantity;
  });
  // promoCents = solo la 2.ª funda; giftCents = el protector de regalo.
  return { originalCents, totalCents, promoCents: originalCents - totalCents - giftCents, giftCents, caseCount };
}

/** Envío a Islas Baleares (códigos postales 07xxx). */
export const BALEARES_SHIPPING_CENTS = 1799;

/** Si el envío gratis (pedido con funda) también se aplica a Baleares. */
export const FREE_SHIPPING_IN_BALEARES: boolean = false;

export type DeliveryMethod = "delivery" | "pickup" | "nacex_point";

export interface ShippingSettings {
  flatCents: number;
  nacexCents: number;
  freeThresholdCents: number;
}

export const DEFAULT_SHIPPING_SETTINGS: ShippingSettings = {
  flatCents: 799,
  nacexCents: 499,
  freeThresholdCents: 5500,
};

export function isBalearesPostalCode(postalCode?: string | null): boolean {
  return /^07\d{3}$/.test((postalCode ?? "").replace(/\s/g, ""));
}

/** ¿El pedido tiene envío gratis? (lleva al menos una funda, o supera el importe del admin). */
export function qualifiesForFreeShipping(
  caseCount: number,
  subtotalCents: number,
  settings: ShippingSettings,
): boolean {
  if (caseCount >= 1) return true;
  return settings.freeThresholdCents > 0 && subtotalCents >= settings.freeThresholdCents;
}

/** Coste del envío en céntimos. */
export function computeShippingCents(
  method: DeliveryMethod,
  opts: { postalCode?: string | null; subtotalCents: number; caseCount: number },
  settings: ShippingSettings,
): number {
  if (method === "pickup") return 0;

  const free = qualifiesForFreeShipping(opts.caseCount, opts.subtotalCents, settings);

  if (method === "nacex_point") return free ? 0 : settings.nacexCents;

  if (isBalearesPostalCode(opts.postalCode)) {
    return free && FREE_SHIPPING_IN_BALEARES ? 0 : BALEARES_SHIPPING_CENTS;
  }

  return free ? 0 : settings.flatCents;
}

/** Aplica un % de descuento a un precio en céntimos. */
export function applyPercentDiscount(cents: number, percent: number): number {
  if (!percent || percent <= 0) return cents;
  return Math.max(0, Math.round((cents * (100 - percent)) / 100));
}

export function formatEuros(cents: number): string {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} €`;
  }
}

/** Texto que se muestra en correos cuando se ha usado un código. */
export function discountNoteText(code: string, percent: number, savedCents: number): string {
  return `Código ${code} aplicado (−${percent} %) · Ahorras ${formatEuros(savedCents)}`;
}

// ---------------------------------------------------------------------------
// Fundas MagSafe
//   El cliente elige "Normal" o "MagSafe". La elección viaja como atributo
//   { key: "Tipo", value: "MagSafe" } y cada tipo tiene su propio stock por modelo.
// ---------------------------------------------------------------------------
export const CASE_TYPE_KEY = "Tipo";
export const MAGSAFE_VALUE = "MagSafe";

/** Suplemento de la funda MagSafe de catálogo (céntimos). 500 = +5 € (19,99 → 24,99). */
export const MAGSAFE_EXTRA_CENTS: number = 500;

/** Descuento fijo de lanzamiento en fundas personalizadas: 300 = −3 €. */
export const CUSTOM_CASE_DISCOUNT_CENTS = 300;

/** Suplemento de la funda personalizada MagSafe (céntimos). 500 = +5 € (22,99 → 27,99). */
export const MAGSAFE_EXTRA_CUSTOM_CENTS: number = 500;

export function isMagSafeAttrs(attrs?: Array<{ key: string; value: string }> | null): boolean {
  return (attrs ?? []).some((a) => a.key === CASE_TYPE_KEY && a.value === MAGSAFE_VALUE);
}

/** Suplemento (céntimos) de una línea según sea MagSafe y/o personalizada. */
export function magsafeExtraCents(
  attrs: Array<{ key: string; value: string }> | null | undefined,
  opts: { isCase: boolean; custom: boolean },
): number {
  if (!opts.isCase || !isMagSafeAttrs(attrs)) return 0;
  return opts.custom ? MAGSAFE_EXTRA_CUSTOM_CENTS : MAGSAFE_EXTRA_CENTS;
}

/** Suma céntimos a un importe "19.99" y lo devuelve en el mismo formato. */
export function addCentsToAmount(amount: string, cents: number): string {
  if (!cents) return amount;
  return ((Math.round(parseFloat(amount) * 100) + cents) / 100).toFixed(2);
}
