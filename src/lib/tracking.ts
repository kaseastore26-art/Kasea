// Seguimiento de envíos con MRW.
// El número es el "Número de envío" de MRW (p. ej. 04322F307461).

export function cleanTracking(n: string | null | undefined): string {
  return String(n ?? "").replace(/\s+/g, "").trim().toUpperCase();
}

/** Enlace directo a la página de seguimiento de MRW de ese envío. */
export function trackingUrl(number: string | null | undefined, _postalCode?: string | null): string | null {
  const n = cleanTracking(number);
  if (!n) return null;
  return `https://www.mrw.es/seguimiento_envios/MRW_resultados_consultas.asp?modo=nacional&envio=${encodeURIComponent(n)}`;
}

/** Código postal guardado en el pedido (admite los dos formatos de dirección). */
export function orderPostalCode(shippingAddress: any): string | null {
  const a = shippingAddress?.address ?? shippingAddress ?? null;
  return a?.postal_code ?? null;
}
