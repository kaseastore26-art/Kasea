/* eslint-disable @typescript-eslint/no-explicit-any */
// Admin → Opiniones: revisar, publicar, rechazar y responder.
// Ninguna opinión sale en la web hasta que se publica aquí.
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BadgeCheck, Check, Loader2, Mail, MessageSquareReply, RotateCcw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Stars } from "@/components/reviews/Stars";
import {
  bulkRequestReviewsAdmin,
  deleteReview,
  listReviewsAdmin,
  replyToReview,
  setReviewStatus,
} from "@/lib/reviews.functions";

export const Route = createFileRoute("/_authenticated/admin/opiniones")({
  component: AdminOpiniones,
});

type Status = "pending" | "published" | "rejected";
const TABS: Array<{ key: Status; label: string }> = [
  { key: "pending", label: "Por revisar" },
  { key: "published", label: "Publicadas" },
  { key: "rejected", label: "Rechazadas" },
];

function fmt(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function AdminOpiniones() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Status>("pending");
  const listFn = useServerFn(listReviewsAdmin);
  const statusFn = useServerFn(setReviewStatus);
  const deleteFn = useServerFn(deleteReview);
  const bulkFn = useServerFn(bulkRequestReviewsAdmin);
  const { data, isLoading } = useQuery({
    queryKey: ["admin-reviews", tab],
    queryFn: () => listFn({ data: { status: tab } }),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-reviews"] });

  async function changeStatus(id: string, status: Status, msg: string) {
    setBusy(id);
    try {
      await statusFn({ data: { id, status } });
      await refresh();
      toast.success(msg);
    } catch (e) {
      toast.error("No se pudo cambiar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    if (!confirm("¿Borrar esta opinión para siempre?")) return;
    setBusy(id);
    try {
      await deleteFn({ data: { id } });
      await refresh();
      toast.success("Opinión borrada");
    } catch (e) {
      toast.error("No se pudo borrar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  }

  async function bulk() {
    setBulkBusy(true);
    try {
      const check = await bulkFn({ data: { dryRun: true } });
      if (!check.count) {
        toast.info("No hay clientes pendientes", {
          description: "A todos los pedidos enviados ya se les ha pedido opinión.",
        });
        return;
      }
      const n = Math.min(30, check.count);
      if (
        !confirm(
          `Hay ${check.count} cliente(s) con pedidos enviados a los que aún no se les ha pedido opinión.\n\n` +
            `Se mandará el correo a ${n} ahora${check.count > n ? " (luego puedes volver a darle para el resto)" : ""}.\n\n¿Mandar?`,
        )
      )
        return;
      const res = await bulkFn({ data: { dryRun: false } });
      toast.success(`Correo mandado a ${res.sent} cliente(s)`, {
        description: res.remaining ? `Quedan ${res.remaining}: vuelve a darle al botón.` : undefined,
      });
    } catch (e) {
      toast.error("No se pudieron mandar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBulkBusy(false);
    }
  }

  const counts = data?.counts ?? { pending: 0, published: 0, rejected: 0 };
  const reviews = data?.reviews ?? [];

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Opiniones</h2>
          <p className="text-sm text-muted-foreground">
            Todas las opiniones llegan aquí primero. Solo salen en la web cuando le das a <strong>Publicar</strong>.
            Publica también las de pocas estrellas si son de clientes de verdad; rechaza solo insultos, spam o
            cosas que no tengan que ver.
          </p>
        </div>
        <Button variant="outline" onClick={bulk} disabled={bulkBusy} className="gap-2">
          {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
          Pedir opinión a clientes anteriores
        </Button>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full border px-4 py-1.5 text-sm ${
              tab === t.key ? "bg-primary text-primary-foreground" : "hover:bg-secondary"
            }`}
          >
            {t.label}
            <span
              className={`ml-2 rounded-full px-1.5 text-xs ${
                t.key === "pending" && counts.pending > 0 && tab !== t.key ? "bg-amber-500 text-white" : "opacity-70"
              }`}
            >
              {counts[t.key]}
            </span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          {tab === "pending" ? "No hay opiniones por revisar." : "No hay opiniones aquí."}
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((r: any) => (
            <div key={r.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Stars value={r.rating} size={18} />
                    <span className="font-medium">{r.author_name}</span>
                    {r.verified ? (
                      <span className="inline-flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800">
                        <BadgeCheck className="h-3 w-3" /> Compra verificada
                      </span>
                    ) : (
                      <span className="rounded bg-secondary px-1.5 py-0.5 text-xs">Desde la web</span>
                    )}
                    {r.rating <= 3 && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Nota baja</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fmt(r.created_at)} · {r.product_title || r.product_handle || "—"}
                    {r.email ? ` · ${r.email}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.status !== "published" && (
                    <Button
                      size="sm"
                      className="gap-1"
                      disabled={busy === r.id}
                      onClick={() => changeStatus(r.id, "published", "Publicada en la web")}
                    >
                      <Check className="h-4 w-4" /> Publicar
                    </Button>
                  )}
                  {r.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1"
                      disabled={busy === r.id}
                      onClick={() => changeStatus(r.id, "rejected", "Rechazada")}
                    >
                      <X className="h-4 w-4" /> Rechazar
                    </Button>
                  )}
                  {r.status === "published" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1"
                      disabled={busy === r.id}
                      onClick={() => changeStatus(r.id, "pending", "Quitada de la web")}
                    >
                      <RotateCcw className="h-4 w-4" /> Quitar de la web
                    </Button>
                  )}
                  {r.status === "rejected" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 text-destructive hover:text-destructive"
                      disabled={busy === r.id}
                      onClick={() => remove(r.id)}
                    >
                      <Trash2 className="h-4 w-4" /> Borrar
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex gap-4">
                {r.photo_url && (
                  <a href={r.photo_url} target="_blank" rel="noreferrer" className="flex-shrink-0">
                    <img src={r.photo_url} alt="Foto del cliente" className="h-24 w-24 rounded-md object-cover" />
                  </a>
                )}
                <p className="whitespace-pre-line text-sm">{r.body || <em className="text-muted-foreground">Sin comentario</em>}</p>
              </div>

              <ReplyBox review={r} onSaved={refresh} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ReplyBox({ review, onSaved }: { review: any; onSaved: () => void }) {
  const replyFn = useServerFn(replyToReview);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string>(review.reply ?? "");
  const [saving, setSaving] = useState(false);

  async function save(value: string) {
    setSaving(true);
    try {
      await replyFn({ data: { id: review.id, reply: value } });
      onSaved();
      setOpen(false);
      toast.success(value ? "Respuesta guardada" : "Respuesta quitada");
    } catch (e) {
      toast.error("No se pudo guardar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return review.reply ? (
      <div className="mt-3 rounded-md border-l-2 border-gold bg-secondary/40 p-3 text-sm">
        <p className="text-xs font-medium">Respuesta de Kasea</p>
        <p className="mt-1 whitespace-pre-line">{review.reply}</p>
        <button onClick={() => setOpen(true)} className="mt-2 text-xs underline">
          Cambiar respuesta
        </button>
      </div>
    ) : (
      <button
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <MessageSquareReply className="h-3.5 w-3.5" /> Responder
      </button>
    );
  }

  return (
    <div className="mt-3">
      <textarea
        rows={3}
        maxLength={1500}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        placeholder="Escribe tu respuesta. Saldrá debajo de la opinión como “Respuesta de Kasea”."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={saving} onClick={() => save(text.trim())}>
          {saving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Guardar respuesta
        </Button>
        {review.reply && (
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save("")}>
            Quitar respuesta
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
