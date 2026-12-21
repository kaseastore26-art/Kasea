// Admin → Suscriptores: correos apuntados a las novedades (con su consentimiento)
// y SEGMENTOS para mandar a cada grupo el correo que le toca.
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listSubscribersAdmin, type SubscriberRow } from "@/lib/newsletter.functions";

export const Route = createFileRoute("/_authenticated/admin/suscriptores")({
  component: AdminSuscriptores,
});

const DAY = 86_400_000;
const SLEEP_DAYS = 60;

type Segment = { id: string; label: string; help: string; test: (r: SubscriberRow) => boolean };

const SEGMENTS: Segment[] = [
  { id: "all", label: "Todos", help: "Todos los apuntados que no se han dado de baja.", test: () => true },
  { id: "no-buy", label: "No compradores", help: "Se apuntaron pero todavía no han comprado.", test: (r) => r.orders === 0 },
  { id: "buy", label: "Compradores", help: "Han hecho al menos un pedido.", test: (r) => r.orders > 0 },
  { id: "repeat", label: "Repiten", help: "Han comprado 2 veces o más.", test: (r) => r.orders >= 2 },
  {
    id: "cart",
    label: "Carrito sin comprar",
    help: "Añadieron algo a la bolsa pero no han comprado.",
    test: (r) => r.orders === 0 && r.addedToCart,
  },
  {
    id: "pay",
    label: "Pago a medias",
    help: "Llegaron a la pantalla de pago y no terminaron.",
    test: (r) => r.orders === 0 && r.reachedPayment,
  },
  {
    id: "code-expired",
    label: "Código caducado",
    help: "No usaron su descuento de la ruleta a tiempo y no han comprado.",
    test: (r) => r.codeExpired && r.orders === 0,
  },
  { id: "code-used", label: "Compraron con su código", help: "Usaron el descuento de la ruleta.", test: (r) => r.codeUsed },
  {
    id: "sleep",
    label: "Dormidos",
    help: `Compraron hace más de ${SLEEP_DAYS} días y no han vuelto.`,
    test: (r) => !!r.lastOrderAt && Date.now() - new Date(r.lastOrderAt).getTime() > SLEEP_DAYS * DAY,
  },
];

function fmt(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function euros(cents: number) {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function AdminSuscriptores() {
  const fn = useServerFn(listSubscribersAdmin);
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-subscribers"], queryFn: () => fn() });
  const [segId, setSegId] = useState("all");
  const [model, setModel] = useState("");
  const [collection, setCollection] = useState("");

  const active = useMemo(() => data.filter((r) => !r.unsubscribed), [data]);
  const used = data.filter((r) => r.codeUsed).length;
  const models = useMemo(() => [...new Set(active.flatMap((r) => r.models))].sort(), [active]);
  const collections = useMemo(() => [...new Set(active.flatMap((r) => r.viewedCollections))].sort(), [active]);

  const seg = SEGMENTS.find((s) => s.id === segId) ?? SEGMENTS[0];
  const list = active.filter(
    (r) =>
      seg.test(r) &&
      (!model || r.models.includes(model)) &&
      (!collection || r.viewedCollections.includes(collection)),
  );

  function exportCsv() {
    const rows = [
      ["email", "fecha_alta", "pedidos", "gastado_eur", "ultimo_pedido", "modelos", "carrito", "llego_a_pagar", "colecciones_vistas", "premio", "codigo", "codigo_usado"],
      ...list.map((r) => [
        r.email,
        r.createdAt.slice(0, 10),
        String(r.orders),
        (r.spentCents / 100).toFixed(2),
        r.lastOrderAt ? r.lastOrderAt.slice(0, 10) : "",
        r.models.join(" | "),
        r.addedToCart ? "si" : "no",
        r.reachedPayment ? "si" : "no",
        r.viewedCollections.join(" | "),
        r.prize ?? "",
        r.code ?? "",
        r.codeUsed ? "si" : "no",
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    const tag = [seg.id, model, collection].filter(Boolean).join("-").replace(/\s+/g, "_").toLowerCase();
    a.download = `suscriptores-${tag}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h2 className="font-display text-2xl">Suscriptores</h2>
        <p className="text-sm text-muted-foreground">
          Personas que han jugado a la ruleta y han aceptado recibir ofertas. Elige un grupo para ver quién está y
          descargar su lista. Si a alguien le toca un regalo, os escribirá por WhatsApp con su código: compruébalo aquí.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          { label: "Apuntados", value: active.length },
          { label: "Han usado su código", value: used },
          { label: "Dados de baja", value: data.length - active.length },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 font-display text-3xl">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Segmentos */}
      <div className="mb-3 flex flex-wrap gap-2">
        {SEGMENTS.map((s) => {
          const n = active.filter(s.test).length;
          const on = s.id === segId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSegId(s.id)}
              className={`rounded-full border px-3 py-1.5 text-sm transition ${
                on ? "border-espresso bg-espresso text-ivory" : "bg-card hover:bg-secondary"
              }`}
            >
              {s.label} <span className={on ? "text-ivory/70" : "text-muted-foreground"}>({n})</span>
            </button>
          );
        })}
      </div>
      <p className="mb-4 text-xs text-muted-foreground">{seg.help}</p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
          aria-label="Filtrar por modelo de iPhone"
        >
          <option value="">Cualquier modelo de iPhone</option>
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={collection}
          onChange={(e) => setCollection(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
          aria-label="Filtrar por colección mirada"
        >
          <option value="">Cualquier colección mirada</option>
          {collections.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={exportCsv} disabled={!list.length} className="ml-auto gap-2">
          <Download className="h-4 w-4" /> Descargar esta lista ({list.length})
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : active.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          Todavía no se ha apuntado nadie.
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          No hay nadie en este grupo todavía.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2">Correo</th>
                <th className="px-4 py-2">Alta</th>
                <th className="px-4 py-2">Pedidos</th>
                <th className="px-4 py-2">Qué ha hecho</th>
                <th className="px-4 py-2">Premio / código</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((r) => (
                <tr key={r.email}>
                  <td className="px-4 py-2">{r.email}</td>
                  <td className="whitespace-nowrap px-4 py-2">{fmt(r.createdAt)}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {r.orders > 0 ? (
                      <>
                        {r.orders} · {euros(r.spentCents)}
                        {r.models.length > 0 && <span className="block text-xs text-muted-foreground">{r.models.join(", ")}</span>}
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap gap-1">
                      {r.addedToCart && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">Carrito</span>}
                      {r.reachedPayment && <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs text-orange-900">Llegó a pagar</span>}
                      {r.orders > 0 && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-900">Compró</span>}
                      {r.viewedCollections.slice(0, 3).map((c) => (
                        <span key={c} className="rounded bg-secondary px-1.5 py-0.5 text-xs">
                          {c}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {r.prize ?? "—"}
                    {r.code && (
                      <span className="block font-mono text-muted-foreground">
                        {r.code}
                        {r.codeUsed ? " · usado" : r.codeExpired ? " · caducado" : ""}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
