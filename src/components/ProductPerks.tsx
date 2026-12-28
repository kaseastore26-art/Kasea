// Bloque de ventajas y datos reales de la ficha de cada funda:
//   envío, devoluciones, promoción, personas viendo, vendidas,
//   pocas unidades (stock real del modelo elegido), fecha de entrega y pago seguro.
// Todos los números son reales: si no hay datos suficientes, la línea no sale.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Eye, Flame, Gift, Heart, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { getProductSocialProof } from "@/lib/social-proof.functions";
import { formatCountdown, shipCountdown } from "@/lib/delivery";
import { GIFT_MIN_CASES, MULTI_CASE_DISCOUNT_PERCENT } from "@/lib/pricing";

/** A partir de cuántas unidades (o menos) avisamos de "quedan pocas". */
export const LOW_STOCK_THRESHOLD = 10;

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-sm">
      <span className="mt-0.5 flex-shrink-0 text-gold">{icon}</span>
      <span>{children}</span>
    </li>
  );
}

const BURGUNDY = "#6b1424";

/**
 * Recuadro destacado de envío con cuenta atrás REAL (hora de Madrid, festivos incluidos).
 * Siempre apunta a la siguiente salida: nunca dice "llegas tarde".
 */
export function ShippingCountdownBox({ showTimer = true }: { showTimer?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const c = now ? shipCountdown(now) : null;
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-[#ead7d0] bg-[#f6ece8] px-4 py-3.5">
      <span
        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: BURGUNDY }}
      >
        <Truck className="h-6 w-6 text-white" strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <p className="text-lg font-extrabold tracking-wide md:text-xl" style={{ color: BURGUNDY }}>
          ENVÍO GRATIS <span className="text-base font-semibold tracking-normal text-espresso">· 24/48 h</span>
        </p>
        {c && (
          <>
            <p className="mt-0.5 text-[15px] leading-snug text-espresso">
              {showTimer && c.secondsLeft != null ? (
                <>
                  Pídela en{" "}
                  <span className="font-extrabold tabular-nums text-[#d0122a]">{formatCountdown(c.secondsLeft)}</span> y{" "}
                  <strong className="font-semibold">sale {c.ships}</strong>
                </>
              ) : showTimer ? (
                <>
                  Pídela ahora y <strong className="font-semibold">sale {c.ships}</strong>
                </>
              ) : (
                <>Pídela ahora</>
              )}
            </p>
            <p className="text-[13.5px] text-muted-foreground">
              Recíbela el{" "}
              <strong className="font-semibold text-espresso">
                {c.from} – {c.to}
              </strong>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** Ventajas fijas + personas viendo y vendidas (datos reales). Va debajo del precio. */
export function ProductPerks({ handle }: { handle: string }) {
  const fn = useServerFn(getProductSocialProof);
  const { data } = useQuery({
    queryKey: ["social-proof", handle],
    queryFn: () => fn({ data: { handle } }),
    staleTime: 60_000,
    refetchInterval: 90_000,
  });

  const viewing =
    data && data.viewingNow >= 2
      ? `${data.viewingNow} personas están viendo esta funda ahora`
      : data && data.viewedToday >= 3
        ? `${data.viewedToday} personas han visto esta funda hoy`
        : data && data.viewedWeek >= 3
          ? `${data.viewedWeek} personas han visto esta funda esta semana`
          : null;
  const sold =
    data && data.sold24h >= 2
      ? `${data.sold24h} vendidas en las últimas 24 horas`
      : data && data.soldWeek >= 2
        ? `${data.soldWeek} vendidas esta semana`
        : null;

  const icon = "h-4 w-4";
  return (
    <div className="mt-5">
    <ShippingCountdownBox />
    <ul className="mt-4 space-y-2.5">
      <Line icon={<Heart className={icon} strokeWidth={1.75} />}>
        Diseñada y hecha por nosotros en España
      </Line>
      <Line icon={<RotateCcw className={icon} strokeWidth={1.75} />}>
        Tu compra protegida · 14 días de devolución
        <Link to="/terminos" className="text-muted-foreground underline-offset-2 hover:underline">
          *
        </Link>
      </Line>
      <Line icon={<Gift className={icon} strokeWidth={1.75} />}>
        2.ª funda −{MULTI_CASE_DISCOUNT_PERCENT} % · Protector de pantalla de regalo con {GIFT_MIN_CASES} fundas
      </Line>
      {viewing && <Line icon={<Eye className={icon} strokeWidth={1.75} />}>{viewing}</Line>}
      {sold && <Line icon={<Flame className={icon} strokeWidth={1.75} />}>{sold}</Line>}
    </ul>
    </div>
  );
}

/** "¡Solo quedan 3 unidades!" con barra roja. Stock real del modelo elegido. */
export function LowStockBar({ stock }: { stock: number }) {
  if (stock <= 0 || stock > LOW_STOCK_THRESHOLD) return null;
  const pct = Math.max(12, Math.round((stock / 15) * 100));
  return (
    <div className="mt-3">
      <p className="text-sm font-medium">
        {stock === 1 ? (
          <>¡Solo queda <span className="text-red-600">1 unidad</span>!</>
        ) : (
          <>¡Solo quedan <span className="text-red-600">{stock} unidades</span>!</>
        )}
      </p>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-red-100">
        <div className="h-full rounded-full bg-red-600" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Fecha de entrega + pago seguro. Va debajo del botón Añadir. */
export function DeliveryAndPayment() {
  // La fecha de entrega ya sale arriba, en el recuadro de envío con la cuenta atrás.
  return (
    <div className="space-y-3 pt-1">
      <div className="text-center">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em]">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} /> Paga de forma segura
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          {["Visa", "Mastercard", "PayPal", "Apple Pay", "Google Pay"].map((m) => (
            <span key={m} className="rounded border border-border bg-background px-2 py-1 text-[11px] font-medium">
              {m}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
