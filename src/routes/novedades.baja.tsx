// "Darme de baja" de las novedades y ofertas (enlace de los correos).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { unsubscribeNewsletter } from "@/lib/newsletter.functions";

export const Route = createFileRoute("/novedades/baja")({
  validateSearch: (s: Record<string, unknown>): { e?: string; t?: string } => ({
    e: typeof s.e === "string" ? s.e : undefined,
    t: typeof s.t === "string" ? s.t : undefined,
  }),
  head: () => ({
    meta: [{ title: "Darme de baja — Kasea Store" }, { name: "robots", content: "noindex" }],
  }),
  component: UnsubscribePage,
});

function UnsubscribePage() {
  const { e, t } = Route.useSearch();
  const fn = useServerFn(unsubscribeNewsletter);
  const [state, setState] = useState<"idle" | "busy" | "ok" | "error">("idle");

  async function confirm() {
    if (!e || !t) return;
    setState("busy");
    try {
      const res = await fn({ data: { e, t } });
      setState(res.ok ? "ok" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="container mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      {!e || !t ? (
        <p className="text-muted-foreground">El enlace no es válido.</p>
      ) : state === "ok" ? (
        <>
          <h1 className="font-display text-3xl">Te has dado de baja</h1>
          <p className="text-muted-foreground">
            No te enviaremos más novedades ni ofertas a <strong>{e}</strong>. Los correos de tus pedidos sí te seguirán
            llegando.
          </p>
          <Link to="/" className="mt-2 border border-foreground px-6 py-3 text-xs uppercase tracking-[0.2em]">
            Volver a la tienda
          </Link>
        </>
      ) : (
        <>
          <h1 className="font-display text-3xl">¿Dejar de recibir novedades?</h1>
          <p className="text-muted-foreground">
            Dejarás de recibir correos con diseños nuevos y ofertas en <strong>{e}</strong>.
          </p>
          {state === "error" && <p className="text-sm text-red-600">No se pudo guardar. Inténtalo más tarde.</p>}
          <button
            onClick={confirm}
            disabled={state === "busy"}
            className="mt-2 bg-foreground px-6 py-3 text-xs uppercase tracking-[0.2em] text-background disabled:opacity-60"
          >
            {state === "busy" ? "Guardando…" : "Sí, darme de baja"}
          </button>
        </>
      )}
    </div>
  );
}
