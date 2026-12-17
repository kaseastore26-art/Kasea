/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Admin → Estadísticas: ventas, pedidos, valor medio, visitas, embudo de
// compra y fundas más vendidas, con comparación con el periodo anterior.
//   - Ventas y pedidos: pedidos reales (pagados / enviados / entregados).
//   - Visitas y embudo: lo que apunta la propia web (lib/site-tracking.ts).
// Todas las fechas en hora de Madrid.
// ============================================================================
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Info, Loader2, RefreshCw } from "lucide-react";
import { checkStatsTracking, getStats } from "@/lib/stats.functions";

export const Route = createFileRoute("/_authenticated/admin/estadisticas")({
  component: AdminEstadisticas,
});

// ---------------------------------------------------------------------------
// Fechas (hora de Madrid)
// ---------------------------------------------------------------------------
const TZ = "Europe/Madrid";
const DAY = 86_400_000;

/** Fecha "AAAA-MM-DD" de un instante, en Madrid. */
function madridYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

/** Instante UTC de las 00:00 de Madrid de un día "AAAA-MM-DD". */
function madridMidnight(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  // Diferencia entre la hora de Madrid y UTC en ese momento (1 h o 2 h).
  const asMadrid = new Date(new Date(guess).toLocaleString("en-US", { timeZone: TZ })).getTime();
  const asUtc = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(guess - (asMadrid - asUtc));
}

function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY);
  return t.toISOString().slice(0, 10);
}

type RangeKey = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";
const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: "today", label: "Hoy" },
  { key: "yesterday", label: "Ayer" },
  { key: "7d", label: "7 días" },
  { key: "30d", label: "30 días" },
  { key: "month", label: "Este mes" },
  { key: "custom", label: "Fechas" },
];

function rangeFor(key: RangeKey, custom: { from: string; to: string }): { from: Date; to: Date; label: string } {
  const now = new Date();
  const today = madridYmd(now);
  switch (key) {
    case "today":
      return { from: madridMidnight(today), to: now, label: "Hoy" };
    case "yesterday": {
      const y = addDaysYmd(today, -1);
      return { from: madridMidnight(y), to: madridMidnight(today), label: "Ayer" };
    }
    case "7d":
      return { from: madridMidnight(addDaysYmd(today, -6)), to: now, label: "Últimos 7 días" };
    case "30d":
      return { from: madridMidnight(addDaysYmd(today, -29)), to: now, label: "Últimos 30 días" };
    case "month":
      return { from: madridMidnight(`${today.slice(0, 8)}01`), to: now, label: "Este mes" };
    case "custom": {
      const from = custom.from || today;
      const to = custom.to && custom.to >= from ? custom.to : from;
      return {
        from: madridMidnight(from),
        to: madridMidnight(addDaysYmd(to, 1)),
        label: `${fmtDay(from)} – ${fmtDay(to)}`,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Formatos
// ---------------------------------------------------------------------------
const eur = (cents: number) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format((cents ?? 0) / 100);
const num = (n: number) => new Intl.NumberFormat("es-ES").format(n ?? 0);
const pct = (n: number) =>
  `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n)} %`;
function fmtDay(ymd: string, withWeekday = false): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withWeekday ? { weekday: "short" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
const ratio = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

/** Variación respecto al periodo anterior, o null si no hay con qué comparar. */
function delta(cur: number, prev: number): number | null {
  if (!prev) return null;
  return ((cur - prev) / prev) * 100;
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------
function AdminEstadisticas() {
  const statsFn = useServerFn(getStats);
  const today = madridYmd(new Date());
  const [rangeKey, setRangeKey] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState({ from: addDaysYmd(today, -6), to: today });
  const [draft, setDraft] = useState(custom);

  const range = useMemo(() => rangeFor(rangeKey, custom), [rangeKey, custom]);
  // La clave usa el día (no el segundo) para no recargar en cada render.
  const qKey = ["admin", "stats", rangeKey, rangeKey === "custom" ? custom : today];

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: qKey,
    queryFn: () => {
      // "Hasta" nunca después de ahora (para "Hoy", "7 días"… es justo ahora).
      const to = Math.min(range.to.getTime(), Date.now());
      return statsFn({ data: { from: range.from.toISOString(), to: new Date(to).toISOString() } });
    },
    staleTime: 60_000,
  });

  const cur = data?.current;
  const prev = data?.previous;
  const visits = cur?.funnel.page_view ?? 0;
  const prevVisits = prev?.funnel.page_view ?? 0;
  const aov = cur && cur.orders ? cur.salesCents / cur.orders : 0;
  const prevAov = prev && prev.orders ? prev.salesCents / prev.orders : 0;
  const conv = ratio(cur?.orders ?? 0, visits);
  const prevConv = ratio(prev?.orders ?? 0, prevVisits);

  return (
    <div className="space-y-6">
      {/* Cabecera + fechas */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl">Estadísticas</h2>
          <p className="text-sm text-muted-foreground">
            {range.label} · comparado con el periodo anterior
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRangeKey(r.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                rangeKey === r.key
                  ? "border-espresso bg-espresso text-ivory"
                  : "border-border bg-background hover:bg-secondary"
              }`}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => refetch()}
            className="ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-border hover:bg-secondary"
            aria-label="Actualizar"
            title="Actualizar"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {rangeKey === "custom" && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-secondary/30 p-3">
          <label className="text-xs text-muted-foreground">
            Desde
            <input
              type="date"
              value={draft.from}
              max={today}
              onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              className="mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm text-foreground"
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Hasta
            <input
              type="date"
              value={draft.to}
              max={today}
              onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              className="mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm text-foreground"
            />
          </label>
          <button
            type="button"
            onClick={() => setCustom(draft)}
            className="rounded-md bg-espresso px-4 py-2 text-sm font-medium text-ivory"
          >
            Ver
          </button>
        </div>
      )}

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          No se pudieron cargar las estadísticas. {error instanceof Error ? error.message : ""}
        </div>
      ) : isLoading || !data || !cur || !prev ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <>
          {!data.funnelReady && (
            <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <p>
                Las <strong>ventas y pedidos</strong> ya son reales. Para ver <strong>visitas y embudo</strong> falta
                crear la tabla de estadísticas en Supabase (un solo paso). Cuando esté, los datos empiezan a contar
                desde ese momento.
              </p>
            </div>
          )}

          {/* Números principales */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Kpi label="Ventas" value={eur(cur.salesCents)} change={delta(cur.salesCents, prev.salesCents)} />
            <Kpi label="Pedidos" value={num(cur.orders)} change={delta(cur.orders, prev.orders)} />
            <Kpi
              label="Valor medio del pedido"
              value={eur(aov)}
              change={delta(aov, prevAov)}
              note={cur.orders ? `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(cur.units / cur.orders)} productos por pedido` : undefined}
            />
            <Kpi label="Visitas" value={num(visits)} change={data.funnelReady ? delta(visits, prevVisits) : null} muted={!data.funnelReady} />
            <Kpi
              label="Conversión"
              value={visits ? pct(conv) : "—"}
              change={visits && prevVisits ? conv - prevConv : null}
              changeIsPoints
              note="Pedidos de cada 100 visitas"
              muted={!data.funnelReady}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <DailyChart daily={data.daily} />
            <FunnelCard funnel={cur.funnel} orders={cur.orders} prevFunnel={prev.funnel} prevOrders={prev.orders} ready={data.funnelReady} />
          </div>

          <TopProducts top={data.top} />

          <TrackingCheck />

          <p className="text-xs text-muted-foreground">
            Ventas y pedidos: pedidos pagados, enviados o entregados (sin cancelados ni reembolsados), con envío
            incluido. Visitas: cada vez que alguien abre la tienda en una pestaña; vuestros navegadores (los que
            abren el Admin) y los robots no cuentan.
          </p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tarjeta de número principal
// ---------------------------------------------------------------------------
function Kpi({
  label,
  value,
  change,
  note,
  changeIsPoints,
  muted,
}: {
  label: string;
  value: string;
  change: number | null;
  note?: string;
  changeIsPoints?: boolean;
  muted?: boolean;
}) {
  const showChange = change !== null && Number.isFinite(change);
  const up = (change ?? 0) > 0.05;
  const down = (change ?? 0) < -0.05;
  return (
    <div className={`rounded-xl border bg-background p-4 ${muted ? "opacity-60" : ""}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums">{value}</p>
      <div className="mt-1 min-h-[1rem] text-xs">
        {showChange ? (
          <span
            className={`inline-flex items-center gap-0.5 font-medium ${
              up ? "text-emerald-700" : down ? "text-red-700" : "text-muted-foreground"
            }`}
          >
            {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : down ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}
            {changeIsPoints
              ? `${change! > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(change!)} puntos`
              : `${change! > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(change!)} %`}
          </span>
        ) : (
          <span className="text-muted-foreground">Sin datos para comparar</span>
        )}
      </div>
      {note && <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Gráfica por días
// ---------------------------------------------------------------------------
type Daily = { day: string; salesCents: number; orders: number; visits: number };
type Metric = "sales" | "orders" | "visits";

function DailyChart({ daily }: { daily: Daily[] }) {
  const [metric, setMetric] = useState<Metric>("sales");
  const [hover, setHover] = useState<number | null>(null);
  const values = daily.map((d) => (metric === "sales" ? d.salesCents : metric === "orders" ? d.orders : d.visits));
  const max = Math.max(1, ...values);
  const fmt = (v: number) => (metric === "sales" ? eur(v) : num(v));
  const n = daily.length;
  const labelEvery = n <= 10 ? 1 : n <= 20 ? 3 : 5;
  const h = hover ?? n - 1;
  const focus = daily[h];

  return (
    <div className="rounded-xl border bg-background p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Por días</p>
        <div className="flex rounded-full border p-0.5 text-xs">
          {(
            [
              ["sales", "Ventas"],
              ["orders", "Pedidos"],
              ["visits", "Visitas"],
            ] as Array<[Metric, string]>
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMetric(k)}
              className={`rounded-full px-3 py-1 ${metric === k ? "bg-espresso text-ivory" : "text-muted-foreground"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {focus && (
        <p className="mb-2 text-xs text-muted-foreground">
          {fmtDay(focus.day, true)}:{" "}
          <span className="font-medium text-foreground">{fmt(values[h])}</span>
          {metric === "sales" && ` · ${num(focus.orders)} pedido${focus.orders === 1 ? "" : "s"}`}
        </p>
      )}
      {n === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Sin datos en estas fechas.</p>
      ) : (
        <div className="flex h-48 items-end gap-[3px]" onMouseLeave={() => setHover(null)}>
          {daily.map((d, i) => {
            const v = values[i];
            const height = v > 0 ? Math.max(3, (v / max) * 100) : 0;
            return (
              <div
                key={d.day}
                className="group flex h-full flex-1 flex-col justify-end"
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
                title={`${fmtDay(d.day, true)}: ${fmt(v)}`}
              >
                <div
                  className="w-full rounded-t-[3px] transition-all duration-300"
                  style={{
                    height: `${height}%`,
                    background: "var(--gold)",
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
                <div className="h-[2px] w-full bg-border" />
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-1.5 flex gap-[3px] text-[10px] text-muted-foreground">
        {daily.map((d, i) => (
          <div key={d.day} className="flex-1 truncate text-center">
            {i % labelEvery === 0 || i === n - 1 ? fmtDay(d.day).replace(".", "") : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Embudo de compra
// ---------------------------------------------------------------------------
function FunnelCard({
  funnel,
  orders,
  prevFunnel,
  prevOrders,
  ready,
}: {
  funnel: Record<string, number>;
  orders: number;
  prevFunnel: Record<string, number>;
  prevOrders: number;
  ready: boolean;
}) {
  const steps = [
    { label: "Visitas", value: funnel.page_view ?? 0, prev: prevFunnel.page_view ?? 0 },
    { label: "Ven un producto", value: funnel.view_product ?? 0, prev: prevFunnel.view_product ?? 0 },
    { label: "Añaden al carrito", value: funnel.add_to_cart ?? 0, prev: prevFunnel.add_to_cart ?? 0 },
    { label: "Van a pagar", value: funnel.begin_checkout ?? 0, prev: prevFunnel.begin_checkout ?? 0 },
    { label: "Compran", value: orders, prev: prevOrders },
  ];
  const top = steps[0].value;
  const noVisits = top === 0;

  // Paso donde más gente se pierde (para señalarlo).
  let worst = -1;
  let worstRate = 101;
  for (let i = 1; i < steps.length; i++) {
    if (noVisits || !steps[i - 1].value || steps[i].value > steps[i - 1].value) continue;
    const r = ratio(steps[i].value, steps[i - 1].value);
    if (r < worstRate) {
      worstRate = r;
      worst = i;
    }
  }

  return (
    <div className={`rounded-xl border bg-background p-4 ${ready ? "" : "opacity-60"}`}>
      <p className="mb-3 text-sm font-medium">Embudo de compra</p>
      <div className="space-y-2.5">
        {steps.map((s, i) => {
          // Sin visitas apuntadas (o datos de antes de empezar a contar) no se
          // muestran porcentajes, para no ver cosas como "1200 %".
          const ofTotal = noVisits ? 0 : Math.min(100, ratio(s.value, top));
          const fromPrev =
            i > 0 && steps[i - 1].value && s.value <= steps[i - 1].value ? ratio(s.value, steps[i - 1].value) : null;
          return (
            <div key={s.label}>
              {i > 0 && fromPrev !== null && (
                <p
                  className={`mb-1 pl-1 text-[11px] ${
                    i === worst ? "font-medium text-red-700" : "text-muted-foreground"
                  }`}
                >
                  ↓ {pct(fromPrev)} pasa a este paso{i === worst ? " · aquí se pierde más gente" : ""}
                </p>
              )}
              <div className="flex items-baseline justify-between text-sm">
                <span>{s.label}</span>
                <span className="tabular-nums">
                  <span className="font-medium">{num(s.value)}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    {noVisits ? "" : i === 0 ? "100 %" : pct(ofTotal)}
                  </span>
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${noVisits ? 0 : s.value ? Math.max(1.5, ofTotal) : 0}%`,
                    background: "var(--gold)",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">
        {noVisits
          ? "Las visitas se cuentan desde el 17 de diciembre. En cuanto entre gente, aquí verás en qué paso se queda."
          : 'Personas distintas en cada paso. "Compran" son pedidos reales.'}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Más vendidos
// ---------------------------------------------------------------------------
function TopProducts({ top }: { top: Array<{ title: string; units: number; cents: number }> }) {
  return (
    <div className="rounded-xl border bg-background p-4">
      <p className="mb-3 text-sm font-medium">Lo más vendido</p>
      {top.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin ventas en estas fechas.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="pb-2 font-normal">Producto</th>
              <th className="pb-2 text-right font-normal">Unidades</th>
              <th className="pb-2 text-right font-normal">Ventas</th>
            </tr>
          </thead>
          <tbody>
            {top.map((t, i) => (
              <tr key={t.title + i} className="border-t">
                <td className="py-2">
                  <span className="mr-2 text-xs text-muted-foreground">{i + 1}</span>
                  {t.title}
                </td>
                <td className="py-2 text-right tabular-nums">{num(t.units)}</td>
                <td className="py-2 text-right tabular-nums">{eur(t.cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Comprobar el contador de visitas (diagnóstico)
// ---------------------------------------------------------------------------
function TrackingCheck() {
  const checkFn = useServerFn(checkStatsTracking);
  const [state, setState] = useState<"idle" | "busy" | { ok: boolean; text: string }>("idle");

  async function run() {
    setState("busy");
    try {
      const r: any = await checkFn();
      setState(
        r.ok
          ? {
              ok: true,
              text: `El contador funciona. Visitas y pasos guardados hasta ahora: ${num(r.total)}. (Tu navegador no cuenta: prueba desde otro móvil.)`,
            }
          : { ok: false, text: `Falla al ${r.step}: ${r.message}` },
      );
    } catch (e) {
      setState({ ok: false, text: e instanceof Error ? e.message : "Error desconocido" });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-xs">
      <button
        type="button"
        onClick={run}
        disabled={state === "busy"}
        className="rounded-md border px-3 py-1.5 font-medium hover:bg-secondary disabled:opacity-50"
      >
        {state === "busy" ? "Comprobando…" : "Comprobar contador de visitas"}
      </button>
      {typeof state === "object" && (
        <span className={state.ok ? "text-emerald-700" : "text-red-700"}>{state.text}</span>
      )}
    </div>
  );
}
