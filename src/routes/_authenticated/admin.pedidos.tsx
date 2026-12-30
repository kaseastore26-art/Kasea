/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Loader2, ChevronDown, Package, Truck, Store, AlertTriangle, Trash2, Banknote, Star, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/shopify";
import { listOrdersAdmin, updateOrderStatus, deleteOrderAdmin, markOrderPaid, shipOrderWithTracking } from "@/lib/admin-catalog.functions";
import { trackingUrl, orderPostalCode } from "@/lib/tracking";
import { requestReviewForOrderAdmin } from "@/lib/reviews.functions";

export const Route = createFileRoute("/_authenticated/admin/pedidos")({
  component: AdminPedidos,
});

const STATUS_LABEL: Record<string, string> = {
  paid: "En preparación",
  fulfilled: "Enviado",
  delivered: "Entregado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};

// Colores por estado: etiqueta y raya a la izquierda de cada pedido.
const STATUS_STYLE: Record<string, { badge: string; bar: string }> = {
  paid: { badge: "bg-amber-100 text-amber-900 border-amber-300", bar: "border-l-amber-400" },
  fulfilled: { badge: "bg-sky-100 text-sky-900 border-sky-300", bar: "border-l-sky-500" },
  delivered: { badge: "bg-emerald-100 text-emerald-900 border-emerald-300", bar: "border-l-emerald-500" },
  cancelled: { badge: "bg-red-100 text-red-800 border-red-300", bar: "border-l-red-500" },
  refunded: { badge: "bg-zinc-100 text-zinc-700 border-zinc-300", bar: "border-l-zinc-400" },
};
const STATUS_STYLE_DEFAULT = { badge: "bg-secondary text-foreground border-border", bar: "border-l-border" };

// Filtros de la lista: "Cancelados" junta cancelados y reembolsados.
type Filter = "all" | "paid" | "fulfilled" | "delivered" | "cancelled";
const FILTERS: Array<{ key: Filter; label: string; chip: string }> = [
  { key: "all", label: "Todos", chip: "bg-espresso text-ivory border-espresso" },
  { key: "paid", label: "En preparación", chip: "bg-amber-100 text-amber-900 border-amber-400" },
  { key: "fulfilled", label: "Enviados", chip: "bg-sky-100 text-sky-900 border-sky-500" },
  { key: "delivered", label: "Entregados", chip: "bg-emerald-100 text-emerald-900 border-emerald-500" },
  { key: "cancelled", label: "Cancelados", chip: "bg-red-100 text-red-800 border-red-400" },
];
const FILTER_KEY = "kasea_admin_pedidos_filtro";
function matchesFilter(status: string, f: Filter): boolean {
  if (f === "all") return true;
  if (f === "cancelled") return status === "cancelled" || status === "refunded";
  return status === f;
}
function norm(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function fmtDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso),
    );
  } catch {
    return iso;
  }
}

function AdminPedidos() {
  const qc = useQueryClient();
  const listFn = useServerFn(listOrdersAdmin);
  const statusFn = useServerFn(updateOrderStatus);
  const deleteFn = useServerFn(deleteOrderAdmin);
  const markPaidFn = useServerFn(markOrderPaid);
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listFn(),
  });
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // Filtro por estado (se recuerda) y buscador por nombre, correo o nº de seguimiento.
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY) as Filter | null;
      if (saved && FILTERS.some((f) => f.key === saved)) setFilter(saved);
    } catch {
      /* sin almacenamiento: se queda en "Todos" */
    }
  }, []);
  function chooseFilter(f: Filter) {
    setFilter(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* nada */
    }
  }
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, paid: 0, fulfilled: 0, delivered: 0, cancelled: 0 };
    for (const o of orders as any[]) for (const f of FILTERS) if (matchesFilter(o.status, f.key)) c[f.key]++;
    return c;
  }, [orders]);
  const shown = useMemo(() => {
    const q = norm(query.trim());
    return (orders as any[]).filter((o) => {
      if (!matchesFilter(o.status, filter)) return false;
      if (!q) return true;
      const hay = norm([o.customer_name, o.email, o.phone, o.tracking_number].filter(Boolean).join(" "));
      return hay.includes(q);
    });
  }, [orders, filter, query]);

  // Borra un pedido concreto (pensado para los pedidos de prueba)
  async function removeOrder(o: any) {
    const who = o.customer_name || o.email || "Cliente";
    const total = formatPrice((o.total_cents ?? 0) / 100, o.currency || "EUR");
    if (
      !confirm(
        `¿Borrar el pedido de ${who} (${total}, ${fmtDate(o.created_at)})?\n\nSe elimina para siempre y no se puede deshacer.`,
      )
    )
      return;
    setDeleting(o.id);
    try {
      await deleteFn({ data: { id: o.id } });
      setExpanded(null);
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
      await qc.invalidateQueries({ queryKey: ["admin", "orders-print"] });
      toast.success("Pedido borrado");
    } catch (e) {
      toast.error("No se pudo borrar el pedido", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setDeleting(null);
    }
  }

  async function changeStatus(id: string, status: string) {
    try {
      const res = await statusFn({
        data: { id, status: status as "paid" | "fulfilled" | "delivered" | "cancelled" | "refunded" },
      });
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Estado actualizado", {
        description: res?.reviewAsked ? "Se le ha mandado el correo para que valore su pedido." : undefined,
      });
    } catch (e) {
      toast.error("No se pudo actualizar", { description: e instanceof Error ? e.message : undefined });
    }
  }

  async function markPaid(id: string) {
    try {
      await markPaidFn({ data: { id } });
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Cobro en efectivo registrado");
    } catch (e) {
      toast.error("No se pudo registrar el cobro", {
        description: e instanceof Error ? e.message : undefined,
      });
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Pedidos</h2>
          <p className="text-sm text-muted-foreground">
            Consulta pedidos, cambia su estado y revisa los diseños personalizados.
          </p>
        </div>
      </div>

      {orders.length > 0 && (
        <div className="mb-5 space-y-3">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => chooseFilter(f.key)}
                  aria-pressed={active}
                  className={`rounded-full border px-3.5 py-1.5 text-sm transition-all ${
                    active ? `${f.chip} font-semibold shadow-sm ring-2 ring-offset-1 ring-espresso/20` : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label} <span className="tabular-nums opacity-80">({counts[f.key]})</span>
                </button>
              );
            })}
          </div>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, correo, teléfono o nº de seguimiento…"
              aria-label="Buscar pedido"
              className="h-10 w-full rounded-full border border-border bg-card pl-9 pr-9 text-sm outline-none focus:border-espresso"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Borrar búsqueda"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {orders.length > 0 && shown.length === 0 ? (
        <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
          {query ? "No hay pedidos que coincidan con la búsqueda." : "No hay pedidos en este estado."}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-lg border border-dashed py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-muted-foreground" strokeWidth={1} />
          <p className="mt-3 text-sm text-muted-foreground">Aún no hay pedidos.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((o: any) => {
            const isOpen = expanded === o.id;
            const address = o.shipping_address?.address ?? o.shipping_address ?? null;
            return (
              <div
                key={o.id}
                className={`rounded-lg border border-l-[6px] bg-card ${(STATUS_STYLE[o.status] ?? STATUS_STYLE_DEFAULT).bar} ${
                  o.status === "cancelled" || o.status === "refunded" ? "opacity-70" : ""
                }`}
              >
                <button
                  onClick={() => setExpanded(isOpen ? null : o.id)}
                  className="flex w-full items-center justify-between gap-4 p-4 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{o.customer_name || o.email || "Cliente"}</span>
                      {o.needs_review && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
                          <AlertTriangle className="h-3 w-3" /> Revisar
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      {o.delivery_method === "pickup" ? (
                        <Store className="h-3.5 w-3.5" />
                      ) : (
                        <Truck className="h-3.5 w-3.5" />
                      )}
                      {fmtDate(o.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums font-medium">
                      {formatPrice((o.total_cents ?? 0) / 100, o.currency || "EUR")}
                    </span>
                    {o.payment_status === "pending" ? (
                      <span className="rounded bg-orange-500 px-2 py-0.5 text-xs font-medium text-white">
                        Pago pendiente
                      </span>
                    ) : o.payment_method === "cash" ? (
                      <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800">
                        Efectivo · Pagado
                      </span>
                    ) : null}
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-medium ${(STATUS_STYLE[o.status] ?? STATUS_STYLE_DEFAULT).badge}`}
                    >
                      {STATUS_LABEL[o.status] ?? o.status}
                    </span>
                    <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t p-4 text-sm">
                    <div className="grid gap-6 md:grid-cols-2">
                      {/* Datos del cliente / entrega */}
                      <div>
                        <h3 className="eyebrow mb-2">Cliente y entrega</h3>
                        <p>{o.email}</p>
                        {o.phone && <p className="text-muted-foreground">{o.phone}</p>}
                        <p className="mt-2 font-medium">
                          {o.delivery_method === "pickup" ? "Recoger en tienda" : "Envío a domicilio"}
                        </p>
                        {o.delivery_method === "delivery" && address && (
                          <p className="mt-1 text-muted-foreground">
                            {[address.line1, address.line2, address.postal_code, address.city, address.country]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        )}
                        <div className="mt-4">
                          <label className="text-xs text-muted-foreground">Estado del pedido</label>
                          <select
                            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            value={o.status}
                            onChange={(e) => changeStatus(o.id, e.target.value)}
                          >
                            {Object.entries(STATUS_LABEL)
                              // En recogida en tienda no hay "Enviado": el cliente pasa a
                              // recogerlo, así que el estado útil es "Entregado".
                              .filter(([v]) => !(o.delivery_method === "pickup" && v === "fulfilled"))
                              .map(([v, l]) => (
                                <option key={v} value={v}>
                                  {l}
                                </option>
                              ))}
                          </select>
                          {o.delivery_method === "pickup" && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Recogida en tienda: marca “Entregado” cuando el cliente lo recoja.
                            </p>
                          )}
                        </div>

                        {o.delivery_method !== "pickup" && <TrackingBox order={o} />}

                        {/* Pago: método + estado, con botón para registrar el cobro en efectivo. */}
                        <div className="mt-4">
                          <label className="text-xs text-muted-foreground">Pago</label>
                          <p className="mt-1 font-medium">
                            {o.payment_method === "cash" ? "Efectivo en tienda" : "Tarjeta (Stripe)"} ·{" "}
                            {o.payment_status === "pending" ? "Pendiente de cobro" : "Pagado"}
                          </p>
                          {o.payment_status === "pending" && (
                            <Button size="sm" className="mt-2 gap-2" onClick={() => markPaid(o.id)}>
                              <Banknote className="h-4 w-4" /> Marcar como cobrado (
                              {formatPrice((o.total_cents ?? 0) / 100, o.currency || "EUR")})
                            </Button>
                          )}
                        </div>

                        <ReviewRequestBox order={o} />

                        {/* Borrar este pedido (p. ej. pedidos de prueba) */}
                        <div className="mt-6 border-t pt-4">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => removeOrder(o)}
                            disabled={deleting !== null}
                            className="gap-2 text-destructive hover:text-destructive"
                          >
                            {deleting === o.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                            Borrar este pedido
                          </Button>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Útil para quitar pedidos de prueba. Te pedirá confirmación.
                          </p>
                        </div>
                      </div>

                      {/* Líneas + totales */}
                      <div>
                        <h3 className="eyebrow mb-2">Artículos</h3>
                        <ul className="space-y-3">
                          {(o.order_items ?? []).map((it: any) => (
                            <li key={it.id} className="border-b pb-3 last:border-0">
                              <div className="flex justify-between gap-2">
                                <span className="flex items-center gap-3">
                                  {it.product_image && !it.custom_designs && (
                                    <a
                                      href={it.product_handle ? `/product/${it.product_handle}` : it.product_image}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Ver la funda"
                                      className="block h-20 w-16 flex-shrink-0 overflow-hidden rounded border bg-white"
                                    >
                                      <img src={it.product_image} alt={it.title} className="h-full w-full object-contain" />
                                    </a>
                                  )}
                                  <span>
                                    {it.title} × {it.quantity}
                                  </span>
                                </span>
                                <span className="tabular-nums">
                                  {formatPrice((it.unit_price_cents * it.quantity) / 100, o.currency || "EUR")}
                                </span>
                              </div>
                              {/* Atributos legibles */}
                              {Array.isArray(it.attributes) && it.attributes.length > 0 && (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {it.attributes
                                    .filter((a: any) => !String(a.value).startsWith("http"))
                                    .map((a: any) => `${a.key}: ${a.value}`)
                                    .join(" · ")}
                                </p>
                              )}
                              {/* Diseño personalizado (para producción) */}
                              {it.custom_designs && (
                                <div className="mt-2 rounded-md border bg-secondary/30 p-3">
                                  <p className="mb-2 text-xs font-medium text-espresso">Diseño personalizado</p>
                                  <div className="flex gap-3">
                                    {it.custom_designs.preview_url && (
                                      <a
                                        href={it.custom_designs.preview_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="block h-24 w-20 flex-shrink-0 overflow-hidden rounded border bg-white"
                                      >
                                        <img
                                          src={it.custom_designs.preview_url}
                                          alt="Diseño"
                                          className="h-full w-full object-contain"
                                        />
                                      </a>
                                    )}
                                    <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
                                      <dt className="text-muted-foreground">Modelo</dt>
                                      <dd>{it.custom_designs.model || "—"}</dd>
                                      <dt className="text-muted-foreground">Texto</dt>
                                      <dd>{it.custom_designs.text_content || "—"}</dd>
                                      <dt className="text-muted-foreground">Fuente</dt>
                                      <dd>{it.custom_designs.font || "—"}</dd>
                                      <dt className="text-muted-foreground">Color</dt>
                                      <dd>{it.custom_designs.color || "—"}</dd>
                                    </dl>
                                  </div>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                        <div className="mt-3 space-y-1 text-sm">
                          <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>
                            <span className="tabular-nums">
                              {formatPrice((o.subtotal_cents ?? 0) / 100, o.currency || "EUR")}
                            </span>
                          </div>
                          <div className="flex justify-between text-muted-foreground">
                            <span>Envío</span>
                            <span className="tabular-nums">
                              {o.shipping_cents === 0
                                ? "Gratis"
                                : formatPrice((o.shipping_cents ?? 0) / 100, o.currency || "EUR")}
                            </span>
                          </div>
                          <div className="flex justify-between border-t pt-1 font-medium">
                            <span>Total</span>
                            <span className="tabular-nums">
                              {formatPrice((o.total_cents ?? 0) / 100, o.currency || "EUR")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


// Nº de envío de MRW (el "Número de envío", p. ej. 04322F307461).
function TrackingBox({ order }: { order: any }) {
  const qc = useQueryClient();
  const shipFn = useServerFn(shipOrderWithTracking);
  const [value, setValue] = useState<string>(order.tracking_number ?? "");
  const [busy, setBusy] = useState(false);
  const saved = order.tracking_number as string | null;
  const link = trackingUrl(saved, orderPostalCode(order.shipping_address));

  async function send() {
    const t = value.replace(/\s+/g, "");
    if (t.length < 4) {
      toast.error("Pega el número de envío de MRW.");
      return;
    }
    setBusy(true);
    try {
      const res = await shipFn({ data: { id: order.id, tracking: t } });
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success(res.emailed ? "Enviado: el cliente ya tiene su seguimiento" : "Seguimiento guardado");
    } catch (e) {
      toast.error("No se pudo guardar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <label htmlFor={`trk-${order.id}`} className="text-xs text-muted-foreground">
        Nº de envío de MRW
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={`trk-${order.id}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="04322F307461"
          autoCapitalize="characters"
          className="block w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums"
        />
        <Button size="sm" onClick={send} disabled={busy} className="shrink-0 gap-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
          {saved ? "Reenviar" : "Enviar al cliente"}
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Marca el pedido como “Enviado” y le manda al cliente un correo con el botón “Seguir mi envío”, que abre su envío en MRW.
      </p>
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline">
          Ver seguimiento en MRW
        </a>
      )}
    </div>
  );
}


// "Pedir opinión": manda al cliente el correo para valorar su pedido.
function ReviewRequestBox({ order }: { order: any }) {
  const qc = useQueryClient();
  const askFn = useServerFn(requestReviewForOrderAdmin);
  const [busy, setBusy] = useState(false);
  const [askedAt, setAskedAt] = useState<string | null>(order.review_requested_at ?? null);
  if (!order.email || ["cancelled", "refunded"].includes(order.status)) return null;

  async function ask() {
    if (askedAt && !confirm("A este cliente ya se le pidió opinión. ¿Mandarle el correo otra vez?")) return;
    setBusy(true);
    try {
      const res = await askFn({ data: { orderId: order.id } });
      setAskedAt(res.at);
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Correo mandado al cliente");
    } catch (e) {
      toast.error("No se pudo mandar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <label className="text-xs text-muted-foreground">Opinión del cliente</label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="gap-2" onClick={ask} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}
          {askedAt ? "Volver a pedir opinión" : "Pedir opinión"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {askedAt
            ? `Pedida el ${fmtDate(askedAt)}`
            : "Se pide sola al marcarlo como Entregado."}
        </span>
      </div>
    </div>
  );
}
