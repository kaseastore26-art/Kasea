// ============================================================================
// Cuenta atrás de envío del carrito: "Pídelo en 3 h 20 min y recíbelo entre
// el jue 17 y el vie 18 dic".
//
// Es una PROMESA calculada con nuestra rutina, no un dato de Loginser:
//   - Lo pedido antes de SHIP_CUTOFF_HOUR (hora de Madrid) sale ese día.
//   - Loginser recoge de lunes a viernes, salvo los días de NO_SHIP_DAYS.
//   - Entrega: entre 1 y 2 días laborables después de salir (24/48 h).
// Cambia aquí la hora o los festivos y vuelve a subir la web.
// ============================================================================

/** Hora límite (Madrid) para que el pedido salga el mismo día. */
export const SHIP_CUTOFF_HOUR = 13;
/** Días sin envíos ni entregas (MM-DD), además de sábados y domingos. */
export const NO_SHIP_DAYS = ["12-24", "12-25", "12-31", "01-01", "01-06"];
/** Días laborables que tarda la mensajería (mínimo y máximo). */
export const TRANSIT_MIN_DAYS = 1;
export const TRANSIT_MAX_DAYS = 2;
/** Mostrar la cuenta atrás en el carrito (apagada; pon true para volver a mostrarla). */
export const DELIVERY_COUNTDOWN_ON = false;

type Ymd = { y: number; m: number; d: number };

/** Fecha y hora actuales en Madrid. */
function madridNow(now: Date): Ymd & { h: number; min: number } {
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
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, min: get("minute") };
}

// Fechas "de calendario" en UTC para sumar días sin líos de horario.
const toDate = ({ y, m, d }: Ymd) => new Date(Date.UTC(y, m - 1, d));
const addDays = (date: Date, n: number) => new Date(date.getTime() + n * 86_400_000);

function isWorkingDay(date: Date): boolean {
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const mmdd = `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  return !NO_SHIP_DAYS.includes(mmdd);
}

function nextWorkingDay(date: Date): Date {
  let d = date;
  while (!isWorkingDay(d)) d = addDays(d, 1);
  return d;
}

function addWorkingDays(date: Date, n: number): Date {
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) left--;
  }
  return d;
}

const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dayLabel = (d: Date) => `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;

export interface DeliveryPromise {
  /** Minutos que faltan para la hora límite de hoy (null si hoy ya no sale). */
  minutesLeft: number | null;
  /** "jue 17" */
  from: string;
  /** "vie 18 dic" */
  to: string;
}

export function deliveryPromise(now = new Date()): DeliveryPromise {
  const t = madridNow(now);
  const today = toDate(t);
  const beforeCutoff = t.h < SHIP_CUTOFF_HOUR;
  const shipsToday = isWorkingDay(today) && beforeCutoff;
  const shipDay = shipsToday ? today : nextWorkingDay(addDays(today, 1));
  const first = addWorkingDays(shipDay, TRANSIT_MIN_DAYS);
  const last = addWorkingDays(shipDay, TRANSIT_MAX_DAYS);
  return {
    minutesLeft: shipsToday ? SHIP_CUTOFF_HOUR * 60 - (t.h * 60 + t.min) : null,
    from: dayLabel(first),
    to: `${dayLabel(last)} ${MONTHS[last.getUTCMonth()]}`,
  };
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/**
 * Aviso suave de Navidad (sin prometer ninguna fecha de entrega):
 * "¿Es un regalo? Haz tu pedido con tiempo y tenlo listo para Navidad."
 * Se ve del 15 de noviembre al 24 de diciembre.
 */
export const CHRISTMAS_NOTE = "¿Es un regalo? Haz tu pedido con tiempo y tenlo listo para Navidad.";
export function showChristmasNote(now = new Date()): boolean {
  const m = now.getMonth();
  const d = now.getDate();
  return (m === 10 && d >= 15) || (m === 11 && d <= 24);
}
