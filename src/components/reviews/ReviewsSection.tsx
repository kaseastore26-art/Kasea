// Bloque "Opiniones de nuestros clientes" de la ficha de producto:
// nota media, barras de 5★ a 1★, buscador, ordenar, tarjetas en columnas,
// fotos de clientes y botón "Escribir una opinión".
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Camera, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { submitWebReview, type PublicReview } from "@/lib/reviews.functions";
import { photoToDataUrl, pickPhoto } from "@/lib/review-photo";
import { StarPicker, Stars, STAR_COLOR } from "./Stars";
import { fmtRating, useReviews } from "./useReviews";

type Sort = "recent" | "best" | "worst" | "photos";
const PAGE = 12;

function fmtDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function ReviewsSection({ handle, productTitle }: { handle: string; productTitle: string }) {
  const { data } = useReviews(handle);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [onlyThis, setOnlyThis] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [writeOpen, setWriteOpen] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);

  const all = data?.reviews ?? [];
  const summary = data?.summary;
  const productCount = data?.product.count ?? 0;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let l = all.filter((r) => (!onlyThis || r.productHandle === handle) && (!q || `${r.body} ${r.author} ${r.productTitle ?? ""}`.toLowerCase().includes(q)));
    if (sort === "photos") l = l.filter((r) => r.photo);
    l = [...l].sort((a, b) => {
      // Las de esta funda, primero.
      const ta = a.productHandle === handle ? 1 : 0;
      const tb = b.productHandle === handle ? 1 : 0;
      if (ta !== tb) return tb - ta;
      if (sort === "best") return b.rating - a.rating || b.date.localeCompare(a.date);
      if (sort === "worst") return a.rating - b.rating || b.date.localeCompare(a.date);
      return b.date.localeCompare(a.date);
    });
    return l;
  }, [all, query, sort, onlyThis, handle]);

  const photos = useMemo(() => all.filter((r) => r.photo).slice(0, 12), [all]);

  // Sin opiniones publicadas todavía: solo una línea discreta.
  if (!summary || summary.count === 0) {
    return (
      <section id="opiniones" className="mx-auto mt-14 max-w-3xl text-center text-sm text-muted-foreground">
        ¿Ya tienes una funda Kasea?{" "}
        <button onClick={() => setWriteOpen(true)} className="font-medium text-foreground underline underline-offset-4">
          Escribe tu opinión
        </button>
        <WriteReviewDialog open={writeOpen} onOpenChange={setWriteOpen} handle={handle} productTitle={productTitle} />
      </section>
    );
  }

  const max = Math.max(...summary.dist, 1);

  return (
    <section id="opiniones" className="mt-20 scroll-mt-24 md:mt-28">
      <h2 className="font-display text-3xl md:text-4xl">Opiniones de nuestros clientes</h2>

      <div className="mt-8 flex flex-col gap-8 md:flex-row md:items-center md:gap-14">
        <div className="flex items-center gap-6 md:block md:text-center">
          <p className="font-display text-6xl leading-none tabular-nums md:text-7xl">{fmtRating(summary.avg)}</p>
          <div>
            <Stars value={summary.avg} size={18} className="md:mt-3" />
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.count} {summary.count === 1 ? "opinión" : "opiniones"}
            </p>
          </div>
        </div>
        <div className="w-full max-w-sm space-y-1.5">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="flex items-center gap-3 text-sm">
              <span className="w-3 text-right font-medium tabular-nums">{n}</span>
              <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden>
                <path
                  d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5z"
                  fill={STAR_COLOR}
                />
              </svg>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E3DED6]">
                <div className="h-full rounded-full bg-espresso" style={{ width: `${(summary.dist[n - 1] / max) * 100}%` }} />
              </div>
              <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{summary.dist[n - 1]}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Fotos de clientes */}
      {photos.length > 0 && (
        <div className="mt-8">
          <p className="mb-3 text-sm font-medium">Fotos de clientes</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photos.map((r) => (
              <button
                key={r.id}
                onClick={() => setPhoto(r.photo)}
                className="h-24 w-24 flex-shrink-0 overflow-hidden rounded-lg bg-secondary md:h-28 md:w-28"
              >
                <img src={r.photo!} alt={`Foto de ${r.author}`} loading="lazy" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Buscador, ordenar, escribir */}
      <div className="mt-8 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Buscar opiniones"
            className="h-11 w-full rounded-md border border-input bg-background pl-9 pr-3 text-[16px] md:text-sm"
          />
        </div>
        <div className="flex gap-3">
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setShown(PAGE);
            }}
            className="h-11 flex-1 rounded-md border border-input bg-background px-3 text-[16px] md:flex-none md:text-sm"
            aria-label="Ordenar opiniones"
          >
            <option value="recent">Más recientes</option>
            <option value="best">Mejor valoradas</option>
            <option value="worst">Peor valoradas</option>
            <option value="photos">Con fotos</option>
          </select>
          {productCount > 0 && (
            <button
              onClick={() => {
                setOnlyThis((v) => !v);
                setShown(PAGE);
              }}
              className={`h-11 whitespace-nowrap rounded-md border px-3 text-sm ${onlyThis ? "border-espresso bg-espresso text-white" : "border-input"}`}
            >
              Solo esta funda ({productCount})
            </button>
          )}
        </div>
        <Button onClick={() => setWriteOpen(true)} className="h-11 md:ml-auto">
          Escribir una opinión
        </Button>
      </div>

      {/* Tarjetas en columnas */}
      {list.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No hay opiniones que coincidan.</p>
      ) : (
        <div className="mt-6 columns-1 gap-4 sm:columns-2 lg:columns-4">
          {list.slice(0, shown).map((r) => (
            <ReviewCard key={r.id} r={r} currentHandle={handle} onPhoto={setPhoto} />
          ))}
        </div>
      )}

      {list.length > shown && (
        <div className="mt-6 text-center">
          <Button variant="outline" onClick={() => setShown((s) => s + PAGE)}>
            Ver más opiniones
          </Button>
        </div>
      )}

      <p className="mt-6 text-xs text-muted-foreground">
        “Compra verificada”: clientes que han comprado en kasea.es o en nuestra tienda.{" "}
        <Link to="/terminos" hash="opiniones" className="underline underline-offset-2 hover:text-foreground">
          ⓘ Sobre las opiniones
        </Link>
      </p>

      <WriteReviewDialog open={writeOpen} onOpenChange={setWriteOpen} handle={handle} productTitle={productTitle} />

      <Dialog open={!!photo} onOpenChange={(o) => !o && setPhoto(null)}>
        <DialogContent className="max-w-2xl border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">Foto del cliente</DialogTitle>
          {photo && <img src={photo} alt="Foto del cliente" className="max-h-[85svh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ReviewCard({
  r,
  currentHandle,
  onPhoto,
}: {
  r: PublicReview;
  currentHandle: string;
  onPhoto: (url: string) => void;
}) {
  return (
    <article className="mb-4 break-inside-avoid rounded-lg border border-[#E6E1DA] bg-background p-4">
      <p className="font-semibold leading-tight">{r.author}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{fmtDate(r.date)}</p>
      <div className="mt-2 flex items-center justify-between gap-2 rounded bg-secondary/70 px-2.5 py-1.5">
        {r.verified ? (
          <span className="inline-flex items-center gap-1 text-xs">
            <BadgeCheck className="h-3.5 w-3.5" /> {r.source === "store" ? "Compra verificada en tienda" : "Compra verificada"}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Valoración: {r.rating}/5</span>
        )}
        <Stars value={r.rating} size={15} />
      </div>
      {r.body && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{r.body}</p>}
      {r.photo && (
        <button onClick={() => onPhoto(r.photo!)} className="mt-3 block overflow-hidden rounded-md">
          <img src={r.photo} alt={`Foto de ${r.author}`} loading="lazy" className="max-h-56 w-full object-cover" />
        </button>
      )}
      {r.productHandle && r.productHandle !== currentHandle && r.productTitle && (
        <Link
          to="/product/$handle"
          params={{ handle: r.productHandle }}
          className="mt-3 block text-xs text-muted-foreground underline underline-offset-2"
        >
          {r.productTitle}
        </Link>
      )}
      {r.reply && (
        <div className="mt-3 rounded-md border-l-2 border-gold bg-secondary/40 px-3 py-2 text-xs leading-relaxed">
          <p className="font-semibold">Respuesta de Kasea</p>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{r.reply}</p>
        </div>
      )}
    </article>
  );
}

function WriteReviewDialog({
  open,
  onOpenChange,
  handle,
  productTitle,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  handle: string;
  productTitle: string;
}) {
  const sendFn = useServerFn(submitWebReview);
  const [rating, setRating] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function addPhoto() {
    const f = await pickPhoto();
    if (!f) return;
    try {
      setPhoto(await photoToDataUrl(f));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo usar esa foto");
    }
  }

  async function send() {
    if (!rating) return toast.error("Toca las estrellas para puntuar");
    if (!name.trim()) return toast.error("Escribe tu nombre");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast.error("Escribe un correo válido");
    if (body.trim().length < 3) return toast.error("Cuéntanos algo de tu funda");
    setBusy(true);
    try {
      await sendFn({
        data: { handle, name: name.trim(), email: email.trim(), rating, body: body.trim(), photo, website },
      });
      setDone(true);
    } catch (e) {
      toast.error("No se pudo enviar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  function close(o: boolean) {
    onOpenChange(o);
    if (!o && done) {
      setDone(false);
      setRating(0);
      setBody("");
      setPhoto(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90svh] max-w-md overflow-y-auto">
        {done ? (
          <div className="py-6 text-center">
            <DialogTitle className="font-display text-2xl">¡Gracias!</DialogTitle>
            <p className="mt-3 text-sm text-muted-foreground">
              Hemos recibido tu opinión. La revisaremos y saldrá en la web en unos días.
            </p>
            <Button className="mt-6" onClick={() => close(false)}>
              Cerrar
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <DialogTitle className="font-display text-2xl">Escribir una opinión</DialogTitle>
              <p className="mt-1 text-sm text-muted-foreground">{productTitle}</p>
            </div>
            <StarPicker value={rating} onChange={setRating} />
            <textarea
              rows={4}
              maxLength={1500}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="¿Qué te ha parecido tu funda?"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-[16px] md:text-sm"
            />
            {photo ? (
              <div className="relative inline-block">
                <img src={photo} alt="Tu foto" className="h-20 w-20 rounded-md object-cover" />
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  className="absolute -right-2 -top-2 rounded-full bg-espresso p-1 text-white"
                  aria-label="Quitar foto"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={addPhoto}
                className="inline-flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"
              >
                <Camera className="h-4 w-4" /> Añadir foto (opcional)
              </button>
            )}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Tu nombre"
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-[16px] md:text-sm"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              placeholder="Tu correo (no se publica)"
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-[16px] md:text-sm"
            />
            {/* Campo trampa para robots: oculto para las personas. */}
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
              aria-hidden
            />
            <p className="text-xs text-muted-foreground">
              Revisamos todas las opiniones antes de publicarlas. Solo se verá tu nombre y la inicial del apellido.
            </p>
            <Button onClick={send} disabled={busy} className="h-11 w-full gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Enviar opinión
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
