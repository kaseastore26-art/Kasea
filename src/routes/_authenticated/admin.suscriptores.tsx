// Admin → Suscriptores: correos apuntados a las novedades (con su consentimiento).
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listSubscribersAdmin } from "@/lib/newsletter.functions";

export const Route = createFileRoute("/_authenticated/admin/suscriptores")({
  component: AdminSuscriptores,
});

function fmt(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function AdminSuscriptores() {
  const fn = useServerFn(listSubscribersAdmin);
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-subscribers"], queryFn: () => fn() });
  const active = data.filter((r) => !r.unsubscribed);
  const used = data.filter((r) => r.codeUsed).length;

  function exportCsv() {
    const rows = [["email", "fecha", "premio", "codigo", "codigo_usado"], ...active.map((r) => [r.email, r.createdAt, r.prize ?? "", r.code ?? "", r.codeUsed ? "si" : "no"])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `suscriptores-kasea-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Suscriptores</h2>
          <p className="text-sm text-muted-foreground">
            Personas que han jugado a la ruleta de la web y han aceptado recibir ofertas. Si a alguien le toca un
            regalo (funda, protector, cuerda…), os escribirá por WhatsApp con su código: compruébalo aquí.
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!active.length} className="gap-2">
          <Download className="h-4 w-4" /> Descargar lista (para Klaviyo)
        </Button>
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

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : data.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          Todavía no se ha apuntado nadie.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2">Correo</th>
                <th className="px-4 py-2">Fecha</th>
                <th className="px-4 py-2">Premio</th>
                <th className="px-4 py-2">Código</th>
                <th className="px-4 py-2">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((r) => (
                <tr key={r.email} className={r.unsubscribed ? "text-muted-foreground" : ""}>
                  <td className="px-4 py-2">{r.email}</td>
                  <td className="whitespace-nowrap px-4 py-2">{fmt(r.createdAt)}</td>
                  <td className="px-4 py-2 text-xs">{r.prize ?? "—"}</td>
                  <td className="px-4 py-2 font-mono text-xs">{r.code ?? "—"}</td>
                  <td className="px-4 py-2 text-xs">
                    {r.unsubscribed ? "De baja" : r.codeUsed ? "Ha comprado con su código" : "Apuntado"}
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
