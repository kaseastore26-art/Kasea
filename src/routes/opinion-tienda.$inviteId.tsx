// Página para clientas de la TIENDA FÍSICA: llegan con un enlace/QR de un solo
// uso que crea Kasea desde Admin → Opiniones. Eligen su funda y la valoran.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Camera, CheckCircle2, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StarPicker } from "@/components/reviews/Stars";
import { getStoreInvite, submitStoreReview } from "@/lib/reviews.functions";
import { getProductByHandlePublic, getProductsPublic } from "@/lib/catalog.functions";
import { photoToDataUrl, pickPhoto } from "@/lib/review-photo";

const CUSTOM_HANDLE = "funda-personalizada";
const ACCESSORY_TAGS = ["accesorios", "colgantes", "protectores", "cargadores", "otros", "anillos", "airpods"];

export const Route = createFileRoute("/opinion-tienda/$inviteId")({
  head: () => ({
    meta: [{ title: "Tu opinión — Kasea Store" }, { name: "robots", content: "noindex" }],
  }),
  component: StoreReviewPage,
});

function StoreReviewPage() {
  const { inviteId } = Route.useParams();
  const inviteFn = useServerFn(getStoreInvite);
  const productsFn = useServerFn(getProductsPublic);
  const submitFn = useServerFn(submitStoreReview);
  const validId = /^[0-9a-f-]{36}$/i.test(inviteId);
  const { data: invite, isLoading } = useQuery({
    queryKey: ["store-invite", inviteId],
    queryFn: () => inviteFn({ data: { id: inviteId } }),
    enabled: validId,
    retry: false,
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products-public"],
    queryFn: () => productsFn(),
    enabled: !!invite?.ok,
    staleTime: 5 * 60_000,
  });

  // La funda personalizada no está en el catálogo normal: la añadimos aparte, la primera.
  const customFn = useServerFn(getProductByHandlePublic);
  const { data: customProduct } = useQuery({
    queryKey: ["product", CUSTOM_HANDLE],
    queryFn: () => customFn({ data: { handle: CUSTOM_HANDLE } }),
    enabled: !!invite?.ok,
    staleTime: 5 * 60_000,
  });
  const allProducts = useMemo(
    () => (customProduct ? [customProduct, ...products.filter((p) => p.node.handle !== CUSTOM_HANDLE)] : products),
    [products, customProduct],
  );

  const [q, setQ] = useState("");
  const [handle, setHandle] = useState("");
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Fundas primero; los accesorios detrás.
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const items = allProducts
      .map((p) => p.node)
      .filter((p) => !term || p.title.toLowerCase().includes(term) || (p.handle === CUSTOM_HANDLE && "personalizada".includes(term)));
    const isAcc = (p: (typeof items)[number]) => (p.tags ?? []).some((t) => ACCESSORY_TAGS.includes(t));
    return [...items.filter((p) => !isAcc(p)), ...items.filter(isAcc)];
  }, [allProducts, q]);
  const chosen = allProducts.find((p) => p.node.handle === handle)?.node;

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
    if (!handle) return toast.error("Toca la foto de tu funda en la lista del paso 1");
    if (!rating) return toast.error("Toca las estrellas para puntuar");
    if (!name.trim()) return toast.error("Escribe tu nombre");
    setBusy(true);
    try {
      await submitFn({ data: { id: inviteId, handle, name: name.trim(), rating, body: body.trim(), photo } });
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error("No se pudo enviar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Shell>
        <CheckCircle2 className="mx-auto h-12 w-12 text-gold" strokeWidth={1.2} />
        <h1 className="mt-4 font-display text-3xl">¡Gracias por tu opinión!</h1>
        <p className="mt-3 text-muted-foreground">La revisaremos y aparecerá en la web en unos días.</p>
        <Link to="/fundas-sublimacion" className="mt-8 inline-block">
          <Button>Ver fundas</Button>
        </Link>
      </Shell>
    );
  }

  if (!validId || (invite && !invite.ok)) {
    const used = invite && !invite.ok && invite.reason === "used";
    return (
      <Shell>
        <h1 className="font-display text-3xl">{used ? "Este enlace ya se ha usado" : "Enlace no válido"}</h1>
        <p className="mt-3 text-muted-foreground">
          {used
            ? "Ya recibimos una opinión con este enlace. ¡Gracias!"
            : "Este enlace no funciona o ha caducado. Pídenos uno nuevo en la tienda."}
        </p>
        <Link to="/" className="mt-8 inline-block text-sm uppercase tracking-widest underline">
          Ir a la tienda
        </Link>
      </Shell>
    );
  }

  if (isLoading || !invite) {
    return (
      <Shell>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
      </Shell>
    );
  }

  return (
    <div className="container-luxe max-w-2xl py-10 md:py-14">
      <p className="text-center text-xs uppercase tracking-[0.3em] text-gold">Kasea Store</p>
      <h1 className="mt-2 text-center font-display text-3xl md:text-4xl">¡Gracias por tu compra!</h1>
      <p className="mx-auto mt-3 max-w-md text-center text-sm text-muted-foreground">
        ¿Nos cuentas qué te ha parecido tu funda? Solo te llevará un minuto.
      </p>

      <div className="mt-8 space-y-5">
        <div className="rounded-xl border bg-card p-5">
          <p className="font-medium">1. ¿Qué funda te llevaste?</p>
          {chosen ? (
            <div className="mt-3 flex items-center gap-4">
              {chosen.images.edges[0]?.node.url && (
                <img
                  src={chosen.images.edges[0].node.url}
                  alt=""
                  className="h-20 w-16 flex-shrink-0 rounded bg-white object-contain"
                />
              )}
              <div>
                <p className="font-medium">{chosen.title}</p>
                <button onClick={() => setHandle("")} className="mt-1 text-xs underline">
                  Cambiar
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Busca el nombre del diseño"
                  className="h-11 w-full rounded-md border border-input bg-background pl-9 pr-3 text-[16px] md:text-sm"
                />
              </div>
              <div className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                {list.slice(0, 60).map((p) => (
                  <button
                    key={p.handle}
                    onClick={() => setHandle(p.handle)}
                    className="rounded-md border p-1.5 text-left hover:border-espresso"
                  >
                    {p.images.edges[0]?.node.url && (
                      <img
                        src={p.images.edges[0].node.url}
                        alt=""
                        loading="lazy"
                        className="aspect-[4/5] w-full rounded bg-white object-contain"
                      />
                    )}
                    <span className="mt-1 line-clamp-2 block text-[11px] leading-tight">{p.title}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Toca la foto de tu funda para elegirla.</p>
              {q.trim() && products.length > 0 && list.length === 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  No encontramos ese nombre. Prueba con otra palabra o borra la búsqueda para ver todas.
                </p>
              )}
              {products.length === 0 && (
                <Loader2 className="mx-auto mt-4 h-5 w-5 animate-spin text-muted-foreground" />
              )}
            </>
          )}
        </div>

        <div className="rounded-xl border bg-card p-5">
          <p className="mb-2 font-medium">2. Tu valoración</p>
          <StarPicker value={rating} onChange={setRating} />
          <textarea
            rows={3}
            maxLength={1500}
            placeholder="¿Qué te ha gustado? (opcional)"
            className="mt-3 w-full rounded-md border border-input bg-background px-3 py-2 text-[16px] md:text-sm"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="mt-3">
            {photo ? (
              <div className="relative inline-block">
                <img src={photo} alt="Tu foto" className="h-24 w-24 rounded-md object-cover" />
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
                <Camera className="h-4 w-4" /> Añadir foto de tu funda (opcional)
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5">
          <label className="font-medium" htmlFor="st-name">
            3. Tu nombre
          </label>
          <input
            id="st-name"
            maxLength={60}
            className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-[16px] md:text-sm"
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
        <p className="text-center text-xs text-muted-foreground">Revisamos todas las opiniones antes de publicarlas.</p>
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="container-luxe max-w-lg py-24 text-center">{children}</div>;
}
