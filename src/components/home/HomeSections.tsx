// Bloques nuevos de la portada:
//   DuoCategories  "Belleza que protege" y "¿No ves la funda que quieres?", uno al lado del otro.
//   BestSellers    "Los más vendidos": las 8 fundas que más se venden (cambia solo con las ventas).
//   HomeReviews    opiniones REALES publicadas desde Admin → Opiniones (no sale si no hay).
//   HomeBenefits   4 ventajas debajo de la portada.
//   HomeCollections "Accesorios · Todo lo que tu móvil necesita": las 5 categorías de accesorios.
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { PublicReview } from "@/lib/reviews.functions";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, MessageCircle, Plus, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { getBestSellingPublic, getProductsPublic } from "@/lib/catalog.functions";
import { WHATSAPP_NUMBER } from "@/components/WhatsAppButton";
import { useSiteContent } from "@/hooks/useSiteContent";
import { RichText } from "@/components/RichText";
import { ACCESSORY_TAGS } from "@/lib/pricing";
import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { CatalogPriceComparison } from "@/components/CatalogPriceComparison";
import { useCategoryImages, pickCategoryImage } from "@/hooks/useCategoryImages";
import { CardStars } from "@/components/reviews/CardStars";
import { Stars } from "@/components/reviews/Stars";
import { fmtRating, useReviews } from "@/components/reviews/useReviews";

// ---------------------------------------------------------------------------
// Dos bloques uno al lado del otro (también en el móvil)
// ---------------------------------------------------------------------------
export function DuoCategories({ customImage }: { customImage: string }) {
  const { data: overrides } = useCategoryImages();
  const casesImage = pickCategoryImage(
    overrides,
    "sublimacion",
    "/brand/fundas-movil.png",
    "Mujer llevando una funda Kasea",
  ).url;

  const cards = [
    {
      to: "/fundas-sublimacion" as const,
      image: casesImage,
      alt: "Mujer llevando una funda Kasea",
      eyebrow: "Diseños exclusivos",
      title: "Belleza que protege.",
      text: "Finas, ligeras y resistentes. Diseños que no verás en otro sitio.",
      cta: "Ver fundas",
    },
    {
      to: "/personalizar" as const,
      image: customImage,
      alt: "Funda Kasea personalizada con la foto de un perro",
      eyebrow: "Personalizadas",
      title: "¿No ves la funda que quieres?",
      text: "Sube tu foto, colócala a tu gusto y crea una funda única en un momento.",
      cta: "Personalizar",
    },
  ];

  return (
    <section className="border-b border-border/60 bg-background">
      <div className="container-luxe py-10 md:py-16">
        <div className="grid grid-cols-2 gap-3 md:gap-8">
          {cards.map((c) => (
            <Link key={c.to} to={c.to} className="group flex flex-col">
              <div className="aspect-[3/4] overflow-hidden rounded-xl bg-secondary">
                <img
                  src={c.image}
                  alt={c.alt}
                  loading="lazy"
                  width={800}
                  height={1000}
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
              <div className="mt-3 flex flex-1 flex-col md:mt-6">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground md:text-xs">
                  {c.eyebrow}
                </p>
                <h2 className="mt-1 font-display text-xl leading-tight md:mt-2 md:text-5xl">{c.title}</h2>
                <p className="mt-2 hidden text-base leading-relaxed text-foreground/75 md:block">{c.text}</p>
                <span className="mt-3 inline-flex w-full items-center justify-center gap-2 bg-foreground px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-background transition-all group-hover:opacity-90 md:mt-6 md:w-auto md:self-start md:px-7 md:py-4 md:text-sm">
                  {c.cta}
                  <ArrowRight className="h-3.5 w-3.5 md:h-4 md:w-4" strokeWidth={1.5} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Los más vendidos
// ---------------------------------------------------------------------------
function RowArrows({ onPrev, onNext }: { onPrev: () => void; onNext: () => void }) {
  return (
    <div className="hidden gap-2 md:flex">
      <button
        type="button"
        onClick={onPrev}
        aria-label="Anteriores"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background hover:bg-secondary"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onNext}
        aria-label="Siguientes"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background hover:bg-secondary"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export function BestSellers() {
  const bestFn = useServerFn(getBestSellingPublic);
  const { data: best = [], isLoading } = useQuery({
    queryKey: ["best-selling"],
    queryFn: () => bestFn() as Promise<ShopifyProduct[]>,
    staleTime: 5 * 60_000,
  });
  const top = best.filter((p) => !(p.node.tags ?? []).some((t) => ACCESSORY_TAGS.includes(t))).slice(0, 8);

  return (
    <section className="border-b border-border/60 bg-background">
      <div className="container-luxe py-14 md:py-20">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl md:text-5xl">Los más vendidos</h2>
            <p className="mt-2 text-sm text-muted-foreground md:text-base">Las fundas favoritas de nuestros clientes</p>
          </div>
          <Link
            to="/mas-vendido"
            className="inline-flex flex-shrink-0 items-center gap-1.5 border-b border-foreground pb-0.5 text-sm font-medium"
          >
            Ver todas <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </Link>
        </div>

        {/* Móvil: carrusel de tarjetas grandes (se pasa con el dedo). Ordenador: 4 por fila. */}
        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:gap-6 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
          {isLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="aspect-[4/5] w-[72%] flex-shrink-0 animate-pulse rounded-2xl bg-sand/40 md:w-auto" />
              ))
            : top.map((p, i) => <RankedCard key={p.node.id} product={p} rank={i + 1} />)}
        </div>
      </div>
    </section>
  );
}

function RankedCard({ product, rank }: { product: ShopifyProduct; rank: number }) {
  const p = product.node;
  const img = p.images.edges[0]?.node;
  return (
    <Link
      to="/product/$handle"
      params={{ handle: p.handle }}
      className="group flex w-[72%] flex-shrink-0 snap-start flex-col md:w-auto md:rounded-xl md:border md:border-[#EBE3D6] md:bg-white md:p-3"
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-[#F3F0EB] md:rounded-lg md:bg-white">
        {img && (
          <img
            src={img.url}
            alt={img.altText ?? p.title}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-contain p-4 transition-transform duration-700 group-hover:scale-105"
          />
        )}
        {/* "+" del móvil: lleva a la funda para elegir modelo. */}
        <span
          aria-hidden
          className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white text-espresso shadow-sm md:hidden"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-espresso text-[11px] font-semibold text-white">
            {rank}
          </span>
          {rank === 1 && (
            <span className="rounded bg-gold px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-espresso">
              El más vendido
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col px-0.5 pb-1 pt-3 md:px-1">
        <CardStars handle={p.handle} className="mb-1" />
        <h3 className="font-display text-base leading-tight md:text-lg">{p.title}</h3>
        <p className="mt-auto flex flex-wrap items-baseline gap-2 pt-2 text-base font-semibold tabular-nums">
          <span className="whitespace-nowrap">{formatPrice(p.priceRange.minVariantPrice.amount, p.priceRange.minVariantPrice.currencyCode)}</span>
          <CatalogPriceComparison product={p} />
        </p>
        {/* Lleva a la funda para elegir el modelo de iPhone. */}
        <span className="mt-3 hidden h-10 items-center justify-center rounded-md bg-espresso md:flex text-xs font-semibold uppercase tracking-[0.12em] text-white transition-opacity group-hover:opacity-90 md:h-11 md:text-sm">
          Elegir modelo
        </span>
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Opiniones reales (las publicadas en Admin → Opiniones)
// ---------------------------------------------------------------------------
function initials(name: string) {
  return name
    .replace(".", "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function fmtDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function HomeReviews() {
  const { data } = useReviews();
  const rowRef = useRef<HTMLDivElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const summary = data?.summary;
  // Las más recientes con comentario; primero las que tienen foto.
  const list = (data?.reviews ?? [])
    .filter((r) => r.body.trim().length > 0)
    .sort((a, b) => Number(!!b.photo) - Number(!!a.photo) || b.date.localeCompare(a.date))
    .slice(0, 12);

  if (!summary || summary.count === 0 || list.length === 0) return null;

  const scroll = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.8), behavior: "smooth" });
  };

  return (
    <section id="opiniones" className="scroll-mt-24 border-b border-border/60 bg-sand/20">
      <div className="container-luxe py-14 md:py-20">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Opiniones reales</p>
          <h2 className="mt-2 font-display text-3xl md:text-5xl">Lo que dicen nuestros clientes</h2>
          <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Stars value={summary.avg} size={14} />
            {fmtRating(summary.avg)} · {summary.count} {summary.count === 1 ? "opinión" : "opiniones"}
          </p>
        </div>

        <div
          ref={rowRef}
          className="-mx-4 mt-8 flex snap-x snap-mandatory items-start gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {list.map((r) => (
            <HomeReviewCard key={r.id} r={r} onPhoto={setPhoto} />
          ))}
        </div>

        {list.length > 4 && (
          <div className="mt-6 flex justify-center">
            <RowArrows onPrev={() => scroll(-1)} onNext={() => scroll(1)} />
          </div>
        )}
      </div>

      {/* Foto del cliente en grande */}
      <Dialog open={!!photo} onOpenChange={(o) => !o && setPhoto(null)}>
        <DialogContent className="max-w-2xl border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">Foto del cliente</DialogTitle>
          {photo && <img src={photo} alt="Foto del cliente" className="max-h-[85svh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </section>
  );
}


// Tarjeta de opinión de la portada: "Ver más" si el texto es largo y foto que se amplía.
function HomeReviewCard({ r, onPhoto }: { r: PublicReview; onPhoto: (url: string) => void }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const el = textRef.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 2);
  }, [r.body, open]);

  return (
    <article className="flex w-[80%] flex-shrink-0 snap-start flex-col self-stretch rounded-xl border border-[#EBE3D6] bg-background p-5 sm:w-[46%] lg:w-[calc(25%-12px)]">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-espresso text-xs font-semibold text-gold">
          {initials(r.author)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">{r.author}</p>
          {r.verified && (
            <p className="inline-flex items-center gap-1 text-xs text-green-700">
              <BadgeCheck className="h-3.5 w-3.5" />
              {r.source === "store" ? "Compra verificada en tienda" : "Compra verificada"}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <Stars value={r.rating} size={14} />
        <span className="text-xs text-muted-foreground">{fmtDate(r.date)}</span>
      </div>
      {r.photo && (
        <button
          type="button"
          onClick={() => onPhoto(r.photo!)}
          className="mt-3 block overflow-hidden rounded-lg"
          aria-label={`Ver en grande la foto de ${r.author}`}
        >
          <img
            src={r.photo}
            alt={`Foto de ${r.author}`}
            loading="lazy"
            className="aspect-[4/3] w-full object-cover transition-transform duration-500 hover:scale-105"
          />
        </button>
      )}
      <p ref={textRef} className={`mt-3 text-sm leading-relaxed ${open ? "" : "line-clamp-5"}`}>
        {r.body}
      </p>
      {(long || open) && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-1 self-start text-xs font-semibold underline underline-offset-2"
        >
          {open ? "Ver menos" : "Ver más"}
        </button>
      )}
      {r.productHandle && r.productTitle && (
        <div className="mt-auto pt-4">
          <Link
            to="/product/$handle"
            params={{ handle: r.productHandle }}
            className="block border-t border-[#EBE3D6] pt-3 text-xs text-muted-foreground hover:text-foreground"
          >
            {r.productTitle}
          </Link>
        </div>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// 4 ventajas (debajo de la portada). En móvil, 2 × 2.
// ---------------------------------------------------------------------------
export function HomeBenefits({ className = "" }: { className?: string }) {
  const items = [
    { icon: Truck, title: "Envío gratis", text: "En todas las fundas" },
    { icon: Sparkles, title: "Hecha en España", text: "Diseñada y hecha una a una" },
    { icon: ShieldCheck, title: "Funda 2 en 1", text: "Máxima protección" },
    { icon: MessageCircle, title: "Atención por WhatsApp", text: "Te atendemos nosotros", href: `https://wa.me/${WHATSAPP_NUMBER}` },
  ];
  return (
    <section className={`border-b border-border/60 bg-[#f3ece2] ${className}`}>
      <div className="container-luxe grid grid-cols-4 gap-1.5 py-4 md:gap-6 md:py-8">
        {items.map((it) => {
          const inner = (
            <>
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#6b1424] md:h-12 md:w-12">
                <it.icon className="h-[18px] w-[18px] text-[#f0d08a] md:h-6 md:w-6" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-[10.5px] font-semibold leading-tight text-[#6b1424] md:text-base">{it.title}</span>
                <span className="mt-1 block text-[9px] leading-tight text-foreground/70 md:mt-0.5 md:text-sm md:leading-snug">{it.text}</span>
              </span>
            </>
          );
          // Móvil: las 4 en fila, icono arriba y texto debajo. Ordenador: icono al lado.
          const cls =
            "flex flex-col items-center gap-1.5 rounded-xl border border-[#e6dac6] bg-[#fbf7f1] px-1 py-2.5 text-center md:flex-row md:gap-4 md:p-4 md:text-left";
          return it.href ? (
            <a key={it.title} href={it.href} target="_blank" rel="noopener noreferrer" className={`${cls} transition hover:border-[#b8975a]`}>
              {inner}
            </a>
          ) : (
            <div key={it.title} className={cls}>
              {inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// "Explora por categoría": usa las MISMAS fotos y nombres de Admin → Categorías
// (las de la página de Accesorios). Si una categoría no tiene foto allí, usa la
// de uno de sus productos; si tampoco hay, no sale.
// ---------------------------------------------------------------------------
export function HomeCollections() {
  const { data: overrides } = useCategoryImages();
  const productsFn = useServerFn(getProductsPublic);
  const { data: products = [] } = useQuery({
    queryKey: ["home", "collections-products"],
    queryFn: async () => (await productsFn()) as ShopifyProduct[],
    staleTime: 5 * 60 * 1000,
  });
  const cat = (slug: string) => (overrides ?? []).find((c) => c.slug === slug && c.image_url);
  const productImage = (tag: string) =>
    products.find((p) => (p.node.tags ?? []).includes(tag) && p.node.images?.edges?.[0])?.node.images.edges[0].node.url ?? null;

  const accessory = (slug: string, fallbackTitle: string) => {
    const c = cat(slug);
    return c
      ? { to: `/accesorios/${slug}`, title: c.title || fallbackTitle, image: c.image_url, cover: true }
      : { to: `/accesorios/${slug}`, title: fallbackTitle, image: productImage(slug), cover: false };
  };

  const tiles: Array<{ to: string; title: string; image: string | null; cover: boolean }> = [
    accessory("colgantes", "Cuerdas para el móvil"),
    accessory("protectores", "Protectores"),
    accessory("cargadores", "Cargadores"),
    accessory("anillos", "Anillos MagSafe"),
    accessory("airpods", "Fundas AirPods"),
  ];
  const visible = tiles.filter((t) => t.image);
  if (visible.length < 2) return null;

  return (
    <section className="border-b border-border/60 bg-background">
      <div className="container-luxe py-14 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-base font-semibold uppercase tracking-[0.18em] md:text-lg">Accesorios</p>
            <h2 className="mt-2 font-display text-4xl leading-tight md:text-6xl">Todo lo que tu móvil necesita.</h2>
          </div>
          <Link
            to="/accesorios"
            className="hidden items-center gap-2 border-b border-foreground pb-1 text-sm font-semibold hover:opacity-70 md:inline-flex"
          >
            Ver todos <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </Link>
        </div>
        <div className="-mx-4 mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:mt-10 md:grid md:grid-cols-5 md:gap-5 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
          {visible.map((t) => (
            <Link key={t.to} to={t.to} className="group w-[44%] shrink-0 snap-start sm:w-[30%] md:w-auto">
              <div className="aspect-[3/4] overflow-hidden rounded-xl bg-white">
                <img
                  src={t.image!}
                  alt={t.title}
                  loading="lazy"
                  className={`h-full w-full transition-transform duration-700 group-hover:scale-[1.04] ${
                    t.cover ? "object-cover" : "object-contain p-3"
                  }`}
                />
              </div>
              <p className="mt-3 text-center text-xs font-semibold uppercase leading-tight tracking-[0.1em] md:text-sm">{t.title}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// "Nuestra historia": foto de la tienda + texto de Admin → Contenido.
// Se ven los 3 primeros párrafos; el resto con "Leer toda la historia".
// ---------------------------------------------------------------------------
export function BrandStorySection() {
  const c = useSiteContent();
  const [open, setOpen] = useState(false);
  const lines = (c.brand_text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const PREVIEW = 3;
  const shown = open ? lines : lines.slice(0, PREVIEW);
  return (
    <section className="border-b border-border/60 bg-[#f3ece2]">
      <div className="container-luxe grid items-center gap-8 py-14 md:grid-cols-2 md:gap-16 md:py-24">
        <div className="overflow-hidden rounded-xl">
          <img
            src="/brand/nuestra-historia.jpg"
            alt="Juliana preparando un pedido en la tienda Kasea"
            loading="lazy"
            width={1200}
            height={1200}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Nuestra historia</p>
          <h2 className="mt-2 font-display text-4xl leading-tight text-[#6b1424] md:text-6xl">{c.brand_title || "Así nació Kasea"}</h2>
          <span aria-hidden className="mt-4 block h-0.5 w-14 bg-gold" />
          <div className="mt-6">
            <RichText text={shown.join("\n")} tone="brand" />
          </div>
          {lines.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="mt-5 text-sm font-semibold uppercase tracking-[0.14em] text-[#6b1424] underline underline-offset-4 hover:opacity-80"
            >
              {open ? "Leer menos" : "Leer toda la historia"}
            </button>
          )}
          {c.brand_signature && (
            <p className="mt-8 font-display text-xl italic text-foreground/80">— {c.brand_signature}</p>
          )}
        </div>
      </div>
    </section>
  );
}
