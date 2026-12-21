// ============================================================================
// Estadísticas propias: apunta pasos anónimos del embudo de compra.
//   page_view      → alguien ve una página de la tienda
//   view_product   → abre la ficha de una funda/producto
//   add_to_cart    → añade algo al carrito
//   begin_checkout → pulsa pagar (va a Stripe o hace pedido en tienda)
//
// Cada pestaña del navegador es una "visita" (id aleatorio en sessionStorage).
// No se guarda nada personal. Vuestros navegadores (los que abren el Admin)
// no cuentan. Nunca bloquea ni rompe nada de la tienda.
// ============================================================================
import { trackSiteEvent, type SiteEvent } from "@/lib/stats.functions";

const SID_KEY = "kasea_sid";
const NO_STATS_KEY = "kasea_no_stats";

/** Marca este navegador para que no cuente (se llama al entrar en el Admin). */
export function excludeThisBrowserFromStats() {
  try {
    window.localStorage.setItem(NO_STATS_KEY, "1");
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

function isExcluded(): boolean {
  try {
    return window.localStorage.getItem(NO_STATS_KEY) === "1";
  } catch {
    return false;
  }
}

function sessionId(): string | null {
  try {
    let id = window.sessionStorage.getItem(SID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(SID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

// Id del visitante: SOLO existe si ha jugado a la ruleta y aceptado (ver
// SpinWheel). Sirve para unir lo que hace en la web con su correo y hacer
// segmentos. Sin él, todo sigue siendo anónimo.
const VID_KEY = "kasea_vid";

export function getVisitorId(): string | null {
  try {
    return window.localStorage.getItem(VID_KEY);
  } catch {
    return null;
  }
}

export function setVisitorId(id: string) {
  try {
    window.localStorage.setItem(VID_KEY, id);
  } catch {
    /* sin almacenamiento */
  }
}

/** Id de la visita actual (para unir lo de esta visita al jugar a la ruleta). */
export function currentSessionId(): string | null {
  if (typeof window === "undefined") return null;
  return sessionId();
}

// Evita apuntar dos veces lo mismo seguido (p. ej. React montando dos veces).
let last = { key: "", at: 0 };

export function trackSite(event: SiteEvent, extra: { path?: string; productHandle?: string } = {}) {
  if (typeof window === "undefined") return;
  if (isExcluded()) return;
  const path = extra.path ?? window.location.pathname;
  if (path.startsWith("/admin") || path.startsWith("/login")) return;
  const sid = sessionId();
  if (!sid) return;

  const key = `${event}|${path}|${extra.productHandle ?? ""}`;
  const now = Date.now();
  if (key === last.key && now - last.at < 1500) return;
  last = { key, at: now };

  trackSiteEvent({
    data: {
      sessionId: sid,
      event,
      path: path.slice(0, 300),
      productHandle: extra.productHandle,
      ...(getVisitorId() ? { visitorId: getVisitorId()! } : {}),
    },
  }).catch(() => {
    /* sin estadística, sin problema */
  });
}
