// Admin → Correos automáticos: Bienvenida (7) y Carrito abandonado (3).
// Empiezan APAGADOS: primero enviaos pruebas, y cuando os gusten, encendedlos.
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getEmailFlowsAdmin, sendEmailFlowTestAdmin, setEmailFlowEnabledAdmin } from "@/lib/email-flows.functions";

export const Route = createFileRoute("/_authenticated/admin/correos")({
  component: AdminCorreos,
});

const FLOWS = [
  {
    id: "welcome" as const,
    title: "Bienvenida",
    help: "Al jugar a la ruleta. Correo 1 al momento; del 2 al 7, uno cada día a las 19:00. Si compra, deja de recibirlos.",
    when: (step: number) => (step === 1 ? "Al apuntarse" : `Día ${step} · 19:00`),
  },
  {
    id: "post" as const,
    title: "Después de comprar",
    help: "A quien compra desde que los encendéis. Días 1, 3, 7, 21, 28 y 35 tras el pedido, a las 19:00. Si vuelve a comprar, empieza de nuevo con su nuevo pedido. El del día 21 lleva un código personal del 10 %.",
    when: (step: number) => `Día ${[1, 3, 7, 21, 28, 35][step - 1]} · 19:00`,
  },
  {
    id: "cart" as const,
    title: "Carrito abandonado",
    help: "A quien nos ha dado su correo (ruleta o pantalla de pago) y deja la compra a medias. Antes de cada correo se comprueba que no haya comprado.",
    when: (step: number) => ["A las 2 horas", "A las 24 horas", "A las 48 horas · con 5 %"][step - 1] ?? "",
  },
];

function AdminCorreos() {
  const qc = useQueryClient();
  const fetchFn = useServerFn(getEmailFlowsAdmin);
  const toggleFn = useServerFn(setEmailFlowEnabledAdmin);
  const testFn = useServerFn(sendEmailFlowTestAdmin);
  const { data, isLoading } = useQuery({ queryKey: ["admin-email-flows"], queryFn: () => fetchFn() });
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (data?.adminEmail && !to) setTo(data.adminEmail);
  }, [data?.adminEmail, to]);

  async function toggle(flow: "welcome" | "cart" | "post", enabled: boolean) {
    if (enabled && !confirm("¿Encender estos correos para los clientes de verdad?")) return;
    setBusy(`t-${flow}`);
    try {
      await toggleFn({ data: { flow, enabled } });
      await qc.invalidateQueries({ queryKey: ["admin-email-flows"] });
      toast.success(enabled ? "Correos encendidos" : "Correos apagados");
    } catch {
      toast.error("No se pudo cambiar");
    } finally {
      setBusy(null);
    }
  }

  async function test(flow: "welcome" | "cart" | "post", step: number) {
    if (!to) return toast.error("Escribe tu correo arriba");
    setBusy(`${flow}-${step}`);
    try {
      const res = await testFn({ data: { flow, step, to } });
      if (res.ok) toast.success(`Prueba enviada a ${to}`);
      else toast.error("No se pudo enviar la prueba");
    } catch {
      toast.error("No se pudo enviar la prueba");
    } finally {
      setBusy(null);
    }
  }

  async function testAll(flow: "welcome" | "cart" | "post") {
    const steps = (data?.emails ?? []).filter((e) => e.flow === flow).map((e) => e.step);
    for (const s of steps) await test(flow, s);
  }

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h2 className="font-display text-2xl">Correos automáticos</h2>
        <p className="text-sm text-muted-foreground">
          Se envían solos. Empiezan <strong>apagados</strong>: envíate las pruebas, míralos en tu móvil y, cuando te
          gusten, enciéndelos. Un pedido cuenta para una secuencia si llega en los 5 días siguientes a recibir uno de sus correos.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          { label: "Carritos detectados", value: data.carts.total },
          { label: "Carritos en curso", value: data.carts.open },
          { label: "Recuperados tras un correo", value: data.carts.recovered },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 font-display text-3xl">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-8 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4">
        <label className="text-sm" htmlFor="test-to">
          Enviar pruebas a:
        </label>
        <input
          id="test-to"
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="h-10 min-w-[16rem] flex-1 rounded-md border bg-background px-3 text-sm"
          placeholder="tu@correo.com"
        />
      </div>

      {FLOWS.map((f) => {
        const on = !!data.enabled?.[f.id];
        const emails = data.emails.filter((e) => e.flow === f.id);
        return (
          <section key={f.id} className="mb-10">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl">
                  {f.title}{" "}
                  <span
                    className={`ml-1 rounded px-2 py-0.5 align-middle font-sans text-xs ${
                      on ? "bg-emerald-100 text-emerald-900" : "bg-zinc-100 text-zinc-700"
                    }`}
                  >
                    {on ? "Encendido" : "Apagado"}
                  </span>
                </h3>
                <p className="max-w-xl text-xs text-muted-foreground">{f.help}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => testAll(f.id)} disabled={!!busy}>
                  Enviarme todos
                </Button>
                <Button
                  size="sm"
                  variant={on ? "outline" : "default"}
                  onClick={() => toggle(f.id, !on)}
                  disabled={!!busy}
                >
                  {busy === `t-${f.id}` && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                  {on ? "Apagar" : "Encender"}
                </Button>
              </div>
            </div>
            {(() => {
              const at = data.attributed?.[f.id] ?? { orders: 0, revenueCents: 0, recipients: 0 };
              const eur = (c: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(c / 100);
              const conv = at.recipients ? Math.round((at.orders / at.recipients) * 1000) / 10 : 0;
              return (
                <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Personas que lo han recibido", value: String(at.recipients) },
                    { label: "Pedidos gracias a estos correos", value: String(at.orders) },
                    { label: "Ventas", value: eur(at.revenueCents) },
                    { label: "Conversión · por persona", value: `${conv} % · ${eur(at.recipients ? Math.round(at.revenueCents / at.recipients) : 0)}` },
                  ].map((k) => (
                    <div key={k.label} className="rounded-md border bg-card px-3 py-2">
                      <p className="text-[11px] text-muted-foreground">{k.label}</p>
                      <p className="text-lg font-medium tabular-nums">{k.value}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="divide-y rounded-lg border">
              {emails.map((e) => (
                <div key={`${e.flow}-${e.step}`} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs">{e.step}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{e.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      {f.when(e.step)} · {e.name} · Enviados: {data.counts[`${e.flow}:${e.step}`] ?? 0}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => test(e.flow, e.step)} disabled={!!busy} className="gap-1.5">
                    {busy === `${e.flow}-${e.step}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Enviarme prueba
                  </Button>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
