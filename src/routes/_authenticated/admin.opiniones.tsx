/* eslint-disable @typescript-eslint/no-explicit-any */
// Admin → Opiniones: revisar, publicar, rechazar y responder.
// Ninguna opinión sale en la web hasta que se publica aquí.
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Check, Copy, Loader2, Mail, MessageSquareReply, QrCode, RotateCcw, Store, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Stars } from "@/components/reviews/Stars";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  createStoreInviteAdmin,
  listReviewCandidatesAdmin,
  listStoreInvitesAdmin,
  sendReviewRequestsAdmin,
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
  const { data, isLoading } = useQuery({
    queryKey: ["admin-reviews", tab],
    queryFn: () => listFn({ data: { status: tab } }),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);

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
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setAskOpen(true)} className="gap-2">
            <Mail className="h-4 w-4" /> Pedir opinión a clientes anteriores
          </Button>
          <Button variant="outline" onClick={() => setStoreOpen(true)} className="gap-2">
            <Store className="h-4 w-4" /> Opinión de cliente de tienda
          </Button>
        </div>
      </div>
      <AskReviewsDialog open={askOpen} onOpenChange={setAskOpen} />
      <StoreInviteDialog open={storeOpen} onOpenChange={setStoreOpen} />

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
                        <BadgeCheck className="h-3 w-3" /> {r.source === "store" ? "Compra verificada en tienda" : "Compra verificada"}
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

// ---------------------------------------------------------------------------
// Elegir a qué clientes anteriores pedir opinión
// ---------------------------------------------------------------------------
function fmtDay(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(new Date(iso));
  } catch {
    return "";
  }
}

function AskReviewsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listReviewCandidatesAdmin);
  const sendFn = useServerFn(sendReviewRequestsAdmin);
  const { data: list = [], isLoading } = useQuery({
    queryKey: ["review-candidates"],
    queryFn: () => listFn(),
    enabled: open,
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);

  // Enviados hace menos de 3 días: puede que aún no tengan la funda.
  const isRecent = (c: (typeof list)[number]) =>
    c.status !== "delivered" && Date.now() - new Date(c.shippedAt ?? c.date).getTime() < 3 * 86_400_000;

  useEffect(() => {
    if (open && list.length) setPicked(new Set(list.filter((c) => !isRecent(c)).map((c) => c.orderId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, list]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function send() {
    const ids = list.map((c) => c.orderId).filter((id) => picked.has(id));
    if (!ids.length) return;
    if (!confirm(`¿Mandar el correo pidiendo opinión a ${ids.length} cliente(s)?`)) return;
    let sent = 0;
    setSending({ done: 0, total: ids.length });
    try {
      for (let i = 0; i < ids.length; i += 10) {
        const res = await sendFn({ data: { orderIds: ids.slice(i, i + 10) } });
        sent += res.sent;
        setSending({ done: Math.min(i + 10, ids.length), total: ids.length });
      }
      toast.success(`Correo mandado a ${sent} cliente(s)`);
      onOpenChange(false);
    } catch (e) {
      toast.error("Se paró a medias", {
        description: `Se mandaron ${sent}. ${e instanceof Error ? e.message : ""}`,
      });
    } finally {
      setSending(null);
      await qc.invalidateQueries({ queryKey: ["review-candidates"] });
      await qc.invalidateQueries({ queryKey: ["admin-orders"] });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !sending && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90svh] max-w-2xl flex-col">
        <DialogTitle className="font-display text-2xl">Pedir opinión a clientes anteriores</DialogTitle>
        <p className="text-sm text-muted-foreground">
          Clientes con pedidos enviados o entregados a los que aún no se les ha pedido. Marca a quién mandárselo. Los
          enviados hace menos de 3 días salen sin marcar, porque puede que aún no tengan la funda.
        </p>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No hay clientes pendientes.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Button size="sm" variant="outline" onClick={() => setPicked(new Set(list.map((c) => c.orderId)))}>
                Marcar todos
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPicked(new Set())}>
                Quitar todos
              </Button>
              <span className="ml-auto text-muted-foreground">
                {picked.size} de {list.length} marcados
              </span>
            </div>
            <div className="-mx-2 flex-1 overflow-y-auto px-2">
              <ul className="divide-y rounded-md border">
                {list.map((c) => (
                  <li key={c.orderId}>
                    <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-secondary/50">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4"
                        checked={picked.has(c.orderId)}
                        onChange={() => toggle(c.orderId)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{c.name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs ${
                              c.status === "delivered" ? "bg-green-100 text-green-800" : "bg-secondary"
                            }`}
                          >
                            {c.status === "delivered" ? "Entregado" : "Enviado"}
                          </span>
                          {isRecent(c) && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Reciente</span>
                          )}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {fmtDay(c.date)} · {c.items.join(", ") || "—"}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            <Button onClick={send} disabled={!picked.size || !!sending} className="h-11 gap-2">
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Mandando {sending.done} de {sending.total}… (no cierres)
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" /> Mandar a {picked.size} seleccionado{picked.size === 1 ? "" : "s"}
                </>
              )}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Enlace / QR de un solo uso para clientes de la tienda física
// ---------------------------------------------------------------------------
function StoreInviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const createFn = useServerFn(createStoreInviteAdmin);
  const listFn = useServerFn(listStoreInvitesAdmin);
  const { data: invites = [] } = useQuery({
    queryKey: ["store-invites"],
    queryFn: () => listFn(),
    enabled: open,
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setLink(null);
      setNote("");
    }
  }, [open]);

  async function create() {
    setBusy(true);
    try {
      const res = await createFn({ data: { note: note.trim() || undefined } });
      setLink(res.url);
      await qc.invalidateQueries({ queryKey: ["store-invites"] });
    } catch (e) {
      toast.error("No se pudo crear el enlace", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar");
    }
  }

  const waText = useMemo(
    () =>
      link
        ? encodeURIComponent(`¡Hola! Gracias por tu compra en Kasea 😊 ¿Nos dejas tu opinión? Solo es un minuto: ${link}`)
        : "",
    [link],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] max-w-md overflow-y-auto">
        <DialogTitle className="font-display text-2xl">Opinión de cliente de tienda</DialogTitle>
        {!link ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Crea un enlace para una clienta que ha comprado en la tienda. Sirve <strong>una sola vez</strong> y caduca
              en 30 días. Su opinión saldrá con “Compra verificada en tienda”.
            </p>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={80}
              placeholder="Nombre de la clienta (opcional, solo lo ves tú)"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
            <Button onClick={create} disabled={busy} className="w-full gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />} Crear enlace y QR
            </Button>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <p className="text-sm text-muted-foreground">Que lo escanee con la cámara del móvil:</p>
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(link)}`}
              alt="Código QR"
              width={260}
              height={260}
              className="mx-auto rounded-md border bg-white"
            />
            <p className="break-all rounded-md bg-secondary/60 px-3 py-2 text-xs">{link}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => copy(link)} className="gap-2">
                <Copy className="h-4 w-4" /> Copiar enlace
              </Button>
              <a href={`https://wa.me/?text=${waText}`} target="_blank" rel="noreferrer">
                <Button variant="outline" className="w-full gap-2">
                  Mandar por WhatsApp
                </Button>
              </a>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setLink(null)}>
              Crear otro
            </Button>
          </div>
        )}

        {invites.length > 0 && (
          <div className="mt-2 border-t pt-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Últimos enlaces</p>
            <ul className="space-y-1.5 text-xs">
              {invites.map((iv) => (
                <li key={iv.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    {fmtDay(iv.createdAt)} · {iv.note || "Sin nombre"}
                  </span>
                  {iv.usedAt ? (
                    <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-800">Usado</span>
                  ) : iv.expired ? (
                    <span className="rounded bg-secondary px-1.5 py-0.5">Caducado</span>
                  ) : (
                    <button onClick={() => copy(iv.url)} className="rounded border px-1.5 py-0.5 hover:bg-secondary">
                      Sin usar · copiar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
