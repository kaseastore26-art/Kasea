// Página a la que llega el cliente desde el correo "¿Qué te ha parecido tu funda?".
// Valora cada funda de su pedido (estrellas, comentario y foto opcional).
// Las opiniones quedan PENDIENTES hasta que Kasea las revisa y publica.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Camera, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StarPicker } from "@/components/reviews/Stars";
import { getReviewForm, submitOrderReviews } from "@/lib/reviews.functions";
import { photoToDataUrl, pickPhoto } from "@/lib/review-photo";

export const Route = createFileRoute("/opinion/$orderId")({
  validateSearch: (s: Record<string, unknown>): { t?: string; r?: number } => ({
    t: typeof s.t === "string" ? s.t : undefined,
    r: typeof s.r === "number" || typeof s.r === "string" ? Number(s.r) || undefined : undefined,
  }),
  head: () => ({
    meta: [{ title: "Tu opinión — Kasea Store" }, { name: "robots", content: "noindex" }],
  }),
  component: ReviewPage,
});

interface Draft {
  rating: number;
  body: string;
  photo: string | null;
}

function ReviewPage() {
  const { orderId } = Route.useParams();
  const { t, r } = Route.useSearch();
  const formFn = useServerFn(getReviewForm);
  const submitFn = useServerFn(submitOrderReviews);
  const { data, isLoading } = useQuery({
    queryKey: ["review-form", orderId, t],
    queryFn: () => formFn({ data: { orderId, t: t ?? "" } }),
    enabled: !!t,
    retry: false,
  });

  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!data?.ok) return;
    setName((n) => n || data.name.trim().split(/\s+/).slice(0, 2).join(" "));
    setDrafts((d) => {
      const next = { ...d };
      for (const it of data.items) {
        if (!next[it.handle]) {
          const preset = r && r >= 1 && r <= 5 ? Math.round(r) : 0;
          next[it.handle] = { rating: preset, body: "", photo: null };
        }
      }
      return next;
    });
  }, [data, r]);

  const set = (h: string, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [h]: { ...d[h], ...patch } }));

  async function addPhoto(h: string) {
    const f = await pickPhoto();
    if (!f) return;
    try {
      set(h, { photo: await photoToDataUrl(f) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa foto");
    }
  }

  async function send() {
    if (!data?.ok || !t) return;
    const list = data.items
      .filter((it) => !it.done && (drafts[it.handle]?.rating ?? 0) > 0)
      .map((it) => ({
        handle: it.handle,
        rating: drafts[it.handle].rating,
        body: drafts[it.handle].body.trim(),
        photo: drafts[it.handle].photo,
      }));
    if (!name.trim()) return toast.error("Escribe tu nombre");
    if (!list.length) return toast.error("Toca las estrellas para valorar tu funda");
    setBusy(true);
    try {
      await submitFn({ data: { orderId, t, name: name.trim(), reviews: list } });
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error("No se pudo enviar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  if (!t || (data && !data.ok)) {
    return (
      <Shell>
        <h1 className="font-display text-3xl">Enlace no válido</h1>
        <p className="mt-3 text-muted-foreground">
          Este enlace no funciona o ha caducado. Si quieres dejarnos tu opinión, escríbenos y te ayudamos.
        </p>
        <Link to="/" className="mt-8 inline-block text-sm uppercase tracking-widest underline">
          Ir a la tienda
        </Link>
      </Shell>
    );
  }

  if (isLoading || !data) {
    return (
      <Shell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell>
        <CheckCircle2 className="mx-auto h-12 w-12 text-gold" strokeWidth={1.2} />
        <h1 className="mt-4 font-display text-3xl">¡Gracias por tu opinión!</h1>
        <p className="mt-3 text-muted-foreground">
          La revisaremos y aparecerá en la web en unos días. Nos ayuda muchísimo.
        </p>
        <Link to="/fundas-sublimacion" className="mt-8 inline-block">
          <Button>Ver más fundas</Button>
        </Link>
      </Shell>
    );
  }

  if (!data.ok) return null;
  const pending = data.items.filter((it) => !it.done);

  return (
    <div className="container-luxe max-w-2xl py-10 md:py-14">
      <p className="text-center text-xs uppercase tracking-[0.3em] text-gold">Kasea Store</p>
      <h1 className="mt-2 text-center font-display text-3xl md:text-4xl">¿Qué te ha parecido?</h1>
      <p className="mx-auto mt-3 max-w-md text-center text-sm text-muted-foreground">
        Valora tu funda con estrellas y, si quieres, cuéntanos algo y sube una foto. Solo te llevará un minuto.
      </p>

      {pending.length === 0 ? (
        <p className="mt-10 rounded-lg border bg-card p-6 text-center text-sm">
          Ya nos dejaste tu opinión de este pedido. ¡Gracias!
        </p>
      ) : (
        <div className="mt-8 space-y-5">
          {pending.map((it) => {
            const d = drafts[it.handle] ?? { rating: 0, body: "", photo: null };
            return (
              <div key={it.handle} className="rounded-xl border bg-card p-5">
                <div className="flex items-center gap-4">
                  {it.image && (
                    <img src={it.image} alt="" className="h-20 w-16 flex-shrink-0 rounded object-contain bg-white" />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium leading-snug">{it.title}</p>
                    <div className="mt-2">
                      <StarPicker value={d.rating} onChange={(n) => set(it.handle, { rating: n })} />
                    </div>
                  </div>
                </div>
                <textarea
                  rows={3}
                  maxLength={1500}
                  placeholder="¿Qué te ha gustado? ¿Cómo se ve el diseño, el acabado…? (opcional)"
                  className="mt-4 w-full rounded-md border border-input bg-background px-3 py-2 text-[16px] md:text-sm"
                  value={d.body}
                  onChange={(e) => set(it.handle, { body: e.target.value })}
                />
                <div className="mt-3">
                  {d.photo ? (
                    <div className="relative inline-block">
                      <img src={d.photo} alt="Tu foto" className="h-24 w-24 rounded-md object-cover" />
                      <button
                        type="button"
                        onClick={() => set(it.handle, { photo: null })}
                        className="absolute -right-2 -top-2 rounded-full bg-espresso p-1 text-white"
                        aria-label="Quitar foto"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addPhoto(it.handle)}
                      className="inline-flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
                    >
                      <Camera className="h-4 w-4" /> Añadir foto de tu funda (opcional)
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="rounded-xl border bg-card p-5">
            <label className="text-sm font-medium" htmlFor="rv-name">
              Tu nombre
            </label>
            <input
              id="rv-name"
              maxLength={60}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-[16px] md:text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              En la web solo saldrá tu nombre y la inicial del apellido (por ejemplo, “Laura G.”).
            </p>
          </div>

          <Button onClick={send} disabled={busy} className="h-12 w-full gap-2 text-base">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Enviar mi opinión
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Revisamos todas las opiniones antes de publicarlas.
          </p>
        </div>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="container-luxe max-w-lg py-24 text-center">{children}</div>;
}
