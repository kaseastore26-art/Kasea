import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useDirectCheckout } from "@/lib/direct-checkout";
import { readWheelCode } from "@/lib/wheel-discount";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { CHRISTMAS_NOTE, showChristmasNote } from "@/lib/delivery";
import { trackSite } from "@/lib/site-tracking";
import { ArrowLeft, Shield, Truck, RotateCcw, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatPrice, isVariantAvailable, variantStockLabel, type ShopifyProduct } from "@/lib/shopify";
import { useCartStore } from "@/lib/cart";
import { getCaseStockByTypePublic } from "@/lib/case-stock.functions";
import { CASE_TYPE_KEY, MAGSAFE_EXTRA_CENTS, MAGSAFE_VALUE, addCentsToAmount } from "@/lib/pricing";
import { CaseLayers } from "@/components/CaseLayers";
import { CombineAccessories } from "@/components/CombineAccessories";
import { AIRPODS_HANDLE, AIRPODS_MODELS, DESIGN_ATTR_KEY, RING_HANDLE } from "@/lib/combos";
import { PHONE_MODELS } from "@/lib/phone-models";
import { listProductImageOverridesPublic } from "@/lib/admin.functions";
import { getProductByHandlePublic, getProductsPublic } from "@/lib/catalog.functions";
import { FavoriteButton } from "@/components/FavoriteButton";
import { CatalogPriceComparison } from "@/components/CatalogPriceComparison";
import { SITE_URL } from "@/lib/seo";
import { getReviewSummariesPublic } from "@/lib/reviews.functions";
import { ProductFaq, ProductInfoTabs } from "@/components/reviews/ProductInfoTabs";
import { CardStars } from "@/components/reviews/CardStars";
import { InstagramFeed } from "@/components/InstagramFeed";
import { ReviewsSection } from "@/components/reviews/ReviewsSection";
import { RatingLink } from "@/components/reviews/RatingLink";
import { DeliveryAndPayment, LOW_STOCK_THRESHOLD, LowStockBar, ProductPerks } from "@/components/ProductPerks";


// Etiquetas de accesorios: lo que no las lleva es una funda.
const ACCESSORY_TAGS = ["accesorios", "colgantes", "protectores", "cargadores", "otros", "anillos", "airpods"];

async function fetchProduct(handle: string): Promise<ShopifyProduct | null> {
  return await getProductByHandlePublic({ data: { handle } });
}

export const Route = createFileRoute("/product/$handle")({
  // `collection` es opcional: la clave es opcional (no solo su valor), para que
  // los enlaces a la ficha no estén obligados a pasar `search`.
  validateSearch: (search: Record<string, unknown>): { collection?: string } =>
    typeof search.collection === "string" ? { collection: search.collection } : {},
  loader: async ({ params }) => {
    // Nota de las opiniones publicadas de esta funda (para Google), a la vez
    // que el producto para no hacer esperar.
    const [product, rating] = await Promise.all([
      fetchProduct(params.handle),
      getReviewSummariesPublic()
        .then((all) => all[params.handle] ?? null)
        .catch(() => null as { avg: number; count: number } | null),
    ]);
    if (!product) throw notFound();
    return { product, rating };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) {
      return { meta: [{ title: "Producto no encontrado — Kasea" }, { name: "robots", content: "noindex" }] };
    }
    const p = loaderData.product.node;
    const img = p.images.edges[0]?.node?.url;
    // Las fundas (todo lo que no es accesorio) se presentan a Google como
    // "Nombre · Funda para iPhone", que es lo que la gente busca.
    const isCase = !(p.tags ?? []).some((t) => ACCESSORY_TAGS.includes(t));
    const pageTitle = isCase ? `${p.title} · Funda para iPhone | Kasea Store` : `${p.title} | Kasea Store`;
    // Primero la descripción del producto (lo que hace única a cada funda) y
    // después, si cabe, la frase de los modelos.
    const desc = (p.description ?? "").trim();
    const tail = isCase ? "Elige tu modelo, del iPhone 11 al 17 Pro Max." : "Compra online en Kasea Store.";
    const metaDescription = (
      desc
        ? `${desc} ${tail}`
        : isCase
          ? `${p.title}: funda para iPhone con diseño exclusivo de Kasea. ${tail}`
          : `${p.title} en Kasea Store. ${tail}`
    ).slice(0, 160);
    return {
      meta: [
        { title: pageTitle },
        { name: "description", content: metaDescription },
        { property: "og:title", content: pageTitle },
        { property: "og:description", content: metaDescription },
        { property: "og:type", content: "product" },
        { property: "og:url", content: `${SITE_URL}/product/${params.handle}` },
        { name: "robots", content: "index, follow" },
        ...(img ? [{ property: "og:image", content: img }, { name: "twitter:image", content: img }] : []),
      ],
      links: [{ rel: "canonical", href: `${SITE_URL}/product/${params.handle}` }],
      scripts: [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: p.title,
          description: p.description,
          image: p.images.edges.map((e) => e.node.url).filter(Boolean),
          brand: { "@type": "Brand", name: "Kasea Store" },
          url: `${SITE_URL}/product/${params.handle}`,
          ...(loaderData.rating && loaderData.rating.count > 0
            ? {
                aggregateRating: {
                  "@type": "AggregateRating",
                  ratingValue: loaderData.rating.avg,
                  reviewCount: loaderData.rating.count,
                  bestRating: 5,
                  worstRating: 1,
                },
              }
            : {}),
          offers: {
            "@type": "Offer",
            price: p.priceRange.minVariantPrice.amount,
            priceCurrency: p.priceRange.minVariantPrice.currencyCode,
            availability: "https://schema.org/InStock",
            url: `${SITE_URL}/product/${params.handle}`,
          },
        }),
      }],
    };
  },
  component: ProductPage,
  notFoundComponent: () => (
    <div className="container-luxe py-32 text-center">
      <h1 className="font-display text-4xl">Producto no encontrado</h1>
      <Link to="/tienda" className="inline-flex items-center gap-2 mt-8 text-sm uppercase tracking-widest">
        <ArrowLeft className="h-4 w-4" /> Volver a la tienda
      </Link>
    </div>
  ),
});

function ProductPage() {
  const { product } = Route.useLoaderData();
  const p = product.node;
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [variantIdx, setVariantIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [selectedModel, setSelectedModel] = useState<string>("");
  // Aviso cuando pulsan "Añadir" sin haber elegido modelo
  const [modelError, setModelError] = useState(false);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const [showStickyBuy, setShowStickyBuy] = useState(false);
  const [caseType, setCaseType] = useState<"normal" | "magsafe">("normal");

  const variant = p.variants.edges[variantIdx]?.node;

// Estadísticas propias: alguien abre esta ficha.
useEffect(() => {
  trackSite("view_product", { productHandle: p.handle });
}, [p.handle]);

useEffect(() => {
  const fbq = (window as any).fbq;

  if (typeof fbq === "function" && variant) {
    fbq("track", "ViewContent", {
      content_ids: [variant.id],
      content_type: "product",
      content_name: p.title,
      value: Number(variant.price.amount),
      currency: variant.price.currencyCode,
    });
  }
}, [p.id, p.title, variantIdx]);
  
  const addItem = useCartStore((s) => s.addItem);
  const isLoading = useCartStore((s) => s.isLoading);
  const navigate = useNavigate();
  const { go: payNow } = useDirectCheckout();
  const goPickup = () => {
    try {
      sessionStorage.setItem("kasea_pickup", "1");
    } catch {
      /* sin sessionStorage */
    }
    navigate({ to: "/checkout" });
  };

  // Las fundas y protectores necesitan modelo de iPhone.
  // Los accesorios genéricos (accesorios, colgantes y cargadores) no.
  const productTags = p.tags ?? [];
  // Fundas (todo lo que no es accesorio): llevan las pestañas de información.
  const isCaseProduct = !productTags.some((t) => ACCESSORY_TAGS.includes(t));
  const isProtector = productTags.includes("protectores");

  // Estos protectores de cámara son exclusivos para iPhone 17/18 Pro.
  const isRestrictedCameraProtector =
    isProtector &&
    p.title.toLowerCase().includes("protector de cámara solo para iphone 17");

  const isGeneralCameraProtector =
    isProtector && p.handle === "protector-de-camara";

  const restrictedProModels = [
    "iPhone 17 Pro",
    "iPhone 17 Pro Max",
    "iPhone 18 Pro",
    "iPhone 18 Pro Max",
  ];

  const availablePhoneModels = isRestrictedCameraProtector
    ? restrictedProModels
    : isGeneralCameraProtector
      ? PHONE_MODELS["iPhone"].filter(
          (model) => !restrictedProModels.includes(model),
        )
      : PHONE_MODELS["iPhone"];

  const isGenericAccessory =
    productTags.includes("accesorios") ||
    productTags.includes("colgantes") ||
    productTags.includes("cargadores") ||
    productTags.includes("otros") ||
    productTags.includes("anillos") ||
    productTags.includes("airpods");

  // Anillos MagSafe y fundas AirPods sueltos: se venden con el precio y el
  // STOCK COMPARTIDO de los productos base (los mismos que usa "Combínalo").
  const isRingAcc = productTags.includes("anillos");
  const isAirpodsAcc = productTags.includes("airpods");
  const isComboAcc = isRingAcc || isAirpodsAcc;
  const [airpodsModel, setAirpodsModel] = useState("");
  const comboBaseFn = useServerFn(getProductByHandlePublic);
  const { data: comboBase } = useQuery({
    queryKey: ["combo-base", isRingAcc ? RING_HANDLE : AIRPODS_HANDLE],
    queryFn: () => comboBaseFn({ data: { handle: isRingAcc ? RING_HANDLE : AIRPODS_HANDLE } }),
    enabled: isComboAcc,
    staleTime: 60_000,
  });
  const baseVariant = comboBase?.node.variants.edges[0]?.node;
  const stockVariant = isComboAcc ? baseVariant : variant;
  const inStock = isVariantAvailable(stockVariant);

  const needsModelSelector = !isGenericAccessory;
  const useCaseModelStock = needsModelSelector && !isProtector;

  // Recordar el modelo que la persona eligió en otra funda (solo en su navegador)
  const MODEL_KEY = "kasea_iphone_model";
  useEffect(() => {
    if (!needsModelSelector || selectedModel) return;
    try {
      const saved = localStorage.getItem(MODEL_KEY);
      if (saved && availablePhoneModels.includes(saved)) setSelectedModel(saved);
    } catch {
      /* sin acceso al almacenamiento */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsModelSelector, availablePhoneModels.join("|")]);

  function chooseModel(m: string) {
    setSelectedModel(m);
    setModelError(false);
    if (m) {
      try {
        localStorage.setItem(MODEL_KEY, m);
      } catch {
        /* sin acceso al almacenamiento */
      }
    }
  }

  // Si falta el modelo: llevar al desplegable y avisar, en vez de un botón que no hace nada
  function onAddClick() {
    if (needsModelSelector && !selectedModel) {
      setModelError(true);
      toast.error("Elige tu modelo de iPhone");
      const el = document.getElementById("model-select");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => (el as HTMLSelectElement).focus({ preventScroll: true }), 400);
      }
      return;
    }
    // El botón está siempre activo: si algo impide añadir, lo explicamos en vez de bloquearlo.
    const goToModel = () =>
      document.getElementById("model-select")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (useCaseModelStock && caseStockLoading) {
      toast("Un segundo, estamos comprobando el stock…");
      return;
    }
    if (needsModelSelector && modelOutOfStock) {
      toast.error(
        useCaseModelStock
          ? `${selectedModel}${isMagSafe ? " MagSafe" : ""} está agotado ahora mismo. Prueba ${isMagSafe ? "la versión Normal" : "la versión MagSafe"} u otro modelo.`
          : "Este modelo está agotado ahora mismo.",
      );
      goToModel();
      return;
    }
    if (needsModelSelector && modelStockExceeded) {
      const left = useCaseModelStock ? selectedModelStock : isProtector ? protectorStock : variantStock;
      toast.error(left === 1 ? "Solo queda 1 unidad de este modelo." : `Solo quedan ${left} unidades de este modelo.`);
      return;
    }
    if (!inStock && !useCaseModelStock) {
      toast.error("Ahora mismo está agotado. ¡Vuelve pronto, estamos reponiendo!");
      return;
    }
    void handleAdd(false);
  }

  // Móvil: barra fija con "Añadir" cuando el botón principal no se ve en pantalla
  useEffect(() => {
    const el = addBtnRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShowStickyBuy(!e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const body = document.body;
    if (showStickyBuy) body.setAttribute("data-sticky-buy", "1");
    else body.removeAttribute("data-sticky-buy");
    return () => body.removeAttribute("data-sticky-buy");
  }, [showStickyBuy]);

  const caseStockFn = useServerFn(getCaseStockByTypePublic);

  const { data: caseStockByType, isLoading: caseStockLoading } = useQuery({
    queryKey: ["case-stock-by-type"],
    queryFn: () => caseStockFn(),
    staleTime: 30_000,
    enabled: useCaseModelStock,
  });
  const isMagSafe = useCaseModelStock && caseType === "magsafe";
  const caseModelStock: Record<string, number> =
    (isMagSafe ? caseStockByType?.magsafe : caseStockByType?.normal) ?? {};
  // Precio mostrado: el de la variante + el suplemento si es MagSafe.
  const displayAmount = isComboAcc
    ? (baseVariant?.price.amount ?? variant?.price.amount ?? "0")
    : variant
      ? addCentsToAmount(variant.price.amount, isMagSafe ? MAGSAFE_EXTRA_CENTS : 0)
      : "0";

  const selectedModelStock = useCaseModelStock && selectedModel
    ? Number(caseModelStock[selectedModel] ?? 0)
    : 0;

  // Los protectores tienen stock propio, independiente del stock de fundas.
  // El protector usa una única variante genérica (Default Title).
  const protectorStock = isProtector
    ? Number(variant?.quantityAvailable ?? 0)
    : 0;

  const variantStock = Number(stockVariant?.quantityAvailable ?? 0);

  const modelOutOfStock =
    useCaseModelStock
      ? Boolean(selectedModel) && selectedModelStock <= 0
      : needsModelSelector &&
        Boolean(selectedModel) &&
        (isProtector ? protectorStock : variantStock) <= 0;

  const modelStockExceeded =
    useCaseModelStock
      ? Boolean(selectedModel) && qty > selectedModelStock
      : needsModelSelector &&
        Boolean(selectedModel) &&
        qty > (isProtector ? protectorStock : variantStock);

  const effectiveModelStock = useCaseModelStock
    ? selectedModelStock
    : isProtector
      ? protectorStock
      : variantStock;

  const productsFn = useServerFn(getProductsPublic);
  const { data: related = [] } = useQuery({
    queryKey: ["related", p.id, isCaseProduct],
    queryFn: async () => {
      const all = (await productsFn()) as ShopifyProduct[];
      const available = all.filter((e) => e.node.id !== p.id);

      const pickRandom = (tag: string) => {
        const products = available.filter((e) => (e.node.tags ?? []).includes(tag));
        if (!products.length) return null;
        return products[Math.floor(Math.random() * products.length)];
      };

      const shuffle = <T,>(arr: T[]) => {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      };
      const accCategory = (e: ShopifyProduct) => {
        const tags = e.node.tags ?? [];
        const t = ["colgantes", "protectores", "cargadores", "otros"].find((x) => tags.includes(x));
        return t ? `/accesorios/${t}` : null;
      };

      // En una funda: 8 fundas más, al azar. En un accesorio: uno de cada tipo
      // (como antes) y se completa con más accesorios hasta 8.
      if (isCaseProduct) {
        return shuffle(available.filter((e) => !(e.node.tags ?? []).some((t) => ACCESSORY_TAGS.includes(t))))
          .slice(0, 8)
          .map((product) => ({ product, category: `/product/${product.node.handle}` }));
      }
      const first = [pickRandom("colgantes"), pickRandom("protectores"), pickRandom("cargadores"), pickRandom("otros")].filter(
        (x): x is ShopifyProduct => x !== null,
      );
      const rest = shuffle(available.filter((e) => accCategory(e) && !first.includes(e)));
      return [...first, ...rest]
        .slice(0, 8)
        .map((product) => ({ product, category: accCategory(product) ?? "/tienda" }));
    },
  });

  const handleAdd = async (openCheckout = false, pickup = false) => {
    if (!variant) return;
    if (isComboAcc) {
      if (!baseVariant) return;
      if (isAirpodsAcc && !airpodsModel) {
        toast.error("Elige tu modelo de AirPods");
        return;
      }
      addItem({
        product,
        variantId: baseVariant.id,
        variantTitle: baseVariant.title,
        price: baseVariant.price,
        quantity: qty,
        selectedOptions: baseVariant.selectedOptions ?? [],
        attributes: [
          { key: DESIGN_ATTR_KEY, value: p.title },
          ...(isAirpodsAcc ? [{ key: "Modelo", value: airpodsModel }] : []),
        ],
      });
      if (openCheckout) {
        useCartStore.getState().setOpen(false); // sin abrir la bolsa
        if (pickup) goPickup();
        else await payNow(readWheelCode()?.code ?? null);
      }
      return;
    }
    if (needsModelSelector && !selectedModel) return;
    const effectiveBrand = "iPhone";
    await addItem({
      product,
      variantId: variant.id,
      variantTitle: variant.title,
      price: { ...variant.price, amount: displayAmount },
      quantity: qty,
      selectedOptions: variant.selectedOptions ?? [],
      attributes: needsModelSelector && selectedModel
        ? [
            { key: "Marca", value: effectiveBrand },
            { key: "Modelo", value: selectedModel },
            ...(isMagSafe ? [{ key: CASE_TYPE_KEY, value: MAGSAFE_VALUE }] : []),
          ]
        : undefined,
    });
    const fbq = (window as any).fbq;

if (typeof fbq === "function") {
  fbq("track", "AddToCart", {
    content_ids: [variant.id],
    content_type: "product",
    content_name: p.title,
    value: Number(displayAmount) * qty,
    currency: variant.price.currencyCode,
    contents: [{ id: variant.id, quantity: qty }],
  });
}
    if (openCheckout) {
      // "Comprar ahora": directo a la pantalla de pago de Stripe, sin abrir la bolsa.
      // "Recoger en tienda": a nuestra página con la recogida ya marcada.
      useCartStore.getState().setOpen(false);
      if (pickup) goPickup();
      else await payNow(readWheelCode()?.code ?? null);
    }
  };


  const overridesFn = useServerFn(listProductImageOverridesPublic);
  const { data: overrides } = useQuery({
    queryKey: ["product-overrides", p.handle],
    queryFn: () => overridesFn({ data: { handle: p.handle } }),
    staleTime: 5 * 60_000,
  });
  const images = useMemo(() => {
    const valid = (overrides ?? []).filter((o) => o.image_url && o.image_url.trim() !== "");
    if (valid.length > 0) {
      return valid.map((o) => ({ node: { url: o.image_url, altText: o.alt, isVideo: false } }));
    }
    // Galería completa (fotos + vídeos, en el orden de Admin → Productos).
    if (p.gallery && p.gallery.length > 0) {
      return p.gallery.map((g) => ({ node: { url: g.url, altText: g.alt, isVideo: g.isVideo } }));
    }
    return p.images.edges.map((e) => ({ node: { ...e.node, isVideo: false } }));
  }, [overrides, p.images.edges, p.gallery]);

  return (
    <div className="container-luxe py-6 md:py-8">
      <nav className="text-xs tracking-widest uppercase text-muted-foreground mb-4 md:mb-6">
        <Link to="/" className="hover:text-espresso">Inicio</Link>
        <span className="mx-2">/</span>
        <Link to="/tienda" className="hover:text-espresso">Tienda</Link>
        <span className="mx-2">/</span>
        <span className="text-espresso">{p.title}</span>
      </nav>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-14 [&>*]:min-w-0">
        <ProductGallery
          key={p.id}
          images={images.map((im: { node: { url: string; altText?: string | null; isVideo?: boolean } }) => ({
            url: im.node.url,
            alt: im.node.altText ?? p.title,
            isVideo: !!im.node.isVideo,
          }))}
          index={selectedImgIdx}
          onChange={setSelectedImgIdx}
        />


        <div className="md:sticky md:top-24 md:self-start">
          
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl md:text-4xl leading-tight">{p.title}</h1>
              <span aria-hidden className="mt-3 block h-0.5 w-14 bg-gold" />
            </div>
            <FavoriteButton product={product} className="mt-1 h-11 w-11 flex-shrink-0" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-3">
            <p className="text-3xl font-display">{variant && formatPrice(displayAmount, variant.price.currencyCode)}</p>
            {variant && isCaseProduct && (
              <CatalogPriceComparison product={p} amount={displayAmount} currencyCode={variant.price.currencyCode} magsafe={isMagSafe} detail />
            )}
          </div>
          <RatingLink handle={p.handle} />
          {useCaseModelStock ? (
            /* Ventajas y datos reales (personas viendo, vendidas…) */
            <ProductPerks handle={p.handle} />
          ) : (
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-gold">
              {(p.tags ?? []).some((t) => ACCESSORY_TAGS.includes(t))
                ? "Envío gratis si lo añades con una funda"
                : "Envío gratis"}
            </p>
          )}

          {/* En las fundas la descripción va en la pestaña "Descripción" de abajo. */}
          {p.description && !isCaseProduct && (
            <p className="mt-6 text-muted-foreground leading-relaxed">{p.description}</p>
          )}

          {p.variants.edges.length > 1 && (
            <div className="mt-8">
              <p className="eyebrow mb-3">Variante</p>
              <div className="flex flex-wrap gap-2">
                {p.variants.edges.map((v: { node: { id: string; title: string } }, i: number) => (
                  <button
                    key={v.node.id}
                    onClick={() => setVariantIdx(i)}
                    className={`px-4 py-2.5 text-sm border transition-colors ${variantIdx === i ? "border-espresso bg-espresso text-ivory" : "border-border hover:border-espresso"}`}
                  >
                    {v.node.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {useCaseModelStock && variant && (
            <div className="mt-8">
              <p className="eyebrow mb-3">Tipo de funda</p>
              <div className="grid grid-cols-2 gap-3">
                {([
                  { k: "normal", label: "Normal", cents: 0 },
                  { k: "magsafe", label: "MagSafe", cents: MAGSAFE_EXTRA_CENTS },
                ] as const).map((o) => {
                  const active = caseType === o.k;
                  return (
                    <button
                      key={o.k}
                      type="button"
                      onClick={() => { setCaseType(o.k); setQty(1); }}
                      aria-pressed={active}
                      className={`relative rounded-2xl border-2 px-3 py-3 text-center transition-colors ${active ? "border-espresso bg-white" : "border-border bg-white/60 hover:border-espresso/50"}`}
                    >
                      {active && (
                        <span aria-hidden className="absolute left-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-espresso text-[11px] text-ivory">
                          ✓
                        </span>
                      )}
                      <span className="block font-medium">{o.label}{o.k === "magsafe" ? " 🧲" : ""}</span>
                      <span className="mt-0.5 block text-sm tabular-nums text-muted-foreground">
                        {formatPrice(addCentsToAmount(variant.price.amount, o.cents), variant.price.currencyCode)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {isMagSafe
                  ? "Con imán integrado: compatible con cargadores, soportes y accesorios MagSafe."
                  : "Doble capa, sin imán."}
              </p>
            </div>
          )}

          {needsModelSelector && (
  <div className="mt-8 space-y-4">
    <div>
      <label htmlFor="model-select" className="eyebrow mb-3 block">
        iPhone — elige tu modelo <span className="text-espresso">*</span>
      </label>

      <select
        id="model-select"
        value={selectedModel}
        onChange={(e) => chooseModel(e.target.value)}
        aria-invalid={modelError || undefined}
        className={`w-full h-12 px-4 border ${modelError ? "border-red-600 ring-2 ring-red-600/30" : "border-border"} bg-ivory text-espresso font-medium focus:outline-none focus:border-espresso transition-colors appearance-none cursor-pointer`}
        style={{
          backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3e%3cpath fill='none' stroke='%23333' stroke-width='1.5' d='M1 1l5 5 5-5'/%3e%3c/svg%3e")`,
          backgroundRepeat: "no-repeat",
          backgroundPosition: "right 1rem center",
          paddingRight: "2.5rem",
        }}
      >
        <option value="">— Selecciona el modelo —</option>
        {availablePhoneModels.map((model) => (
          <option
            key={model}
            value={model}
          >
            {model}
            {useCaseModelStock && caseStockByType && Number(caseModelStock[model] ?? 0) <= 0 ? " · agotado" : ""}
          </option>
        ))}
      </select>
      {modelError && !selectedModel && (
        <p className="mt-2 text-sm font-medium text-red-600">Elige tu modelo de iPhone para añadir la funda.</p>
      )}
      {(!useCaseModelStock || !caseStockLoading) && modelOutOfStock && (
  <p className="mt-3 text-sm text-red-600">
    🔴 <strong>{selectedModel}{isMagSafe ? " MagSafe" : ""} sin stock</strong>
    <br />
    Estamos reponiendo unidades.{" "}
    <strong>
      Vuelve a intentarlo más adelante, ¡quizás ya tengamos stock! ✨
    </strong>
  </p>
)}

{useCaseModelStock && !caseStockLoading && selectedModel && effectiveModelStock > 0 && effectiveModelStock <= LOW_STOCK_THRESHOLD && (
  <LowStockBar stock={effectiveModelStock} />
)}
{(!useCaseModelStock || !caseStockLoading) && selectedModel && effectiveModelStock > 0 && !(useCaseModelStock && effectiveModelStock <= LOW_STOCK_THRESHOLD) && (
  <p className="mt-2 text-xs text-muted-foreground">
    {effectiveModelStock} {effectiveModelStock === 1 ? "unidad disponible" : "unidades disponibles"}
  </p>
)}
    </div>

    <p className="text-xs text-muted-foreground">
      ¿No encuentras tu modelo?{" "}
      <Link to="/contacto" className="underline text-espresso hover:opacity-80">
        Pregúntanos
      </Link>{" "}
      y te ayudamos a encontrar la funda perfecta.
    </p>
  </div>
)}
  
          {isRingAcc && (
            <p className="mt-6 rounded-lg bg-secondary px-4 py-3 text-sm">
              🧲 Solo se pega con <strong>funda MagSafe</strong> o con el iPhone sin funda.
            </p>
          )}
          {isAirpodsAcc && (
            <div className="mt-8">
              <p className="eyebrow mb-3">Modelo de AirPods *</p>
              <select
                value={airpodsModel}
                onChange={(e) => setAirpodsModel(e.target.value)}
                className="w-full border border-border bg-background px-4 py-3 text-sm"
              >
                <option value="">— Selecciona el modelo —</option>
                {AIRPODS_MODELS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-8 flex items-center gap-4">
            <div className="flex items-center border border-border">
              <button onClick={() => setQty(Math.max(1, qty - 1))} className="px-4 py-3 hover:bg-secondary">−</button>
              <span className="w-10 text-center">{qty}</span>
              <button
  onClick={() =>
    setQty((current) =>
      effectiveModelStock > 0
        ? Math.min(current + 1, effectiveModelStock)
        : current
    )
  }
  className="px-4 py-3 hover:bg-secondary"
>
  +
</button>
            </div>
            <span className="text-sm text-muted-foreground">
            {modelOutOfStock ? "Sin stock" : variantStockLabel(stockVariant)}
             </span>
          </div>

          <div className="mt-6 space-y-2">
            {/* Un solo botón: añade y abre la bolsa (desde ahí, Finalizar compra o seguir comprando). */}
            <Button
              ref={addBtnRef}
              onClick={onAddClick}
              disabled={isLoading}
              style={{ backgroundColor: "#000", color: "#fff" }}
              className="w-full h-14 rounded-full hover:opacity-90 tracking-[0.2em] uppercase text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>Añadir al carrito{variant ? ` · ${formatPrice(displayAmount, variant.price.currencyCode)}` : ""}</>
              )}
            </Button>
            {useCaseModelStock ? (
              <DeliveryAndPayment />
            ) : (
              <p className="flex items-center justify-center gap-1.5 text-center text-xs font-medium text-foreground">
                <Truck className="h-3.5 w-3.5" strokeWidth={1.75} />
                Recíbelo en 24/48 h
              </p>
            )}
            {showChristmasNote() && (
              <p className="text-center text-xs text-muted-foreground">🎄 {CHRISTMAS_NOTE}</p>
            )}
          </div>

          {useCaseModelStock && (p.ringImage || p.airpodsImage) && (
            <CombineAccessories product={product} caseIsMagSafe={isMagSafe} />
          )}



        </div>
      </div>

      {isCaseProduct && <ProductInfoTabs description={p.description} title={p.title} />}

      {useCaseModelStock && (
        <CaseLayers
          designUrl={images.find((im) => !im.node.isVideo)?.node.url}
          magsafe={isMagSafe}
        />
      )}

      <ReviewsSection handle={p.handle} productTitle={p.title} />

      {/* Barra fija de compra (solo móvil) */}
      {showStickyBuy && variant && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur md:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-muted-foreground">
                {p.title}
                {needsModelSelector && selectedModel ? ` · ${selectedModel}` : ""}
              </p>
              <p className="text-base font-semibold">{formatPrice(displayAmount, variant.price.currencyCode)}</p>
            </div>
            <button
              type="button"
              onClick={onAddClick}
              disabled={isLoading}
              className="h-12 shrink-0 bg-black px-6 text-xs font-semibold uppercase tracking-[0.18em] text-white disabled:opacity-60"
            >
              {needsModelSelector && !selectedModel ? "Elegir modelo" : "Añadir"}
            </button>
          </div>
        </div>
      )}

      {related.length > 0 && (
        <RelatedCarousel
          title="También te puede gustar"
          items={related}
        />
      )}

      {isCaseProduct && <ProductFaq />}

      <InstagramFeed className="mt-20 md:mt-28" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Galería de fotos: foto grande con contador "2/4", flechas (ordenador),
// deslizar con el dedo (móvil) y miniaturas debajo. Con 1 foto, se ve como antes.
// Los vídeos salen como una foto más: solos, en silencio y en bucle.
// ---------------------------------------------------------------------------
function ProductGallery({
  images,
  index,
  onChange,
}: {
  images: Array<{ url: string; alt: string; isVideo?: boolean }>;
  index: number;
  onChange: (i: number) => void;
}) {
  const touchX = useRef<number | null>(null);
  // Forma de cada imagen (ancho / alto), para no recortar montajes con texto.
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const total = images.length;
  const current = Math.min(index, Math.max(0, total - 1));
  const go = (i: number) => {
    if (total === 0) return;
    onChange((i + total) % total);
  };

  useEffect(() => {
    if (index !== current) onChange(current);
  }, [index, current, onChange]);

  return (
    // En ordenador la foto se limita para que quepa entera en la pantalla
    // (4:5 → ancho = alto × 0,8), con el precio y el botón a la vista.
    <div className="w-full min-w-0 md:mx-auto md:max-w-[min(100%,calc((100svh-17rem)*0.8))]">
      <div
        className="relative aspect-[4/5] bg-white overflow-hidden rounded-xl select-none"
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (start == null || end == null || total < 2) return;
          const dx = end - start;
          if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1));
        }}
      >
        {images[current]?.isVideo && (
          <video
            key={images[current].url}
            src={images[current].url}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-label={images[current].alt}
            // absolute: el vídeo se ajusta al recuadro y nunca lo ensancha (en el móvil se salía de la pantalla).
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {images[current] && !images[current].isVideo && (
          <img
            src={images[current].url}
            alt={images[current].alt}
            // Foto 1 (funda sobre blanco): entera con margen. El resto: llenan el recuadro
            // solo si ya tienen forma 4:5 exacta (±2 %); si no (montajes con texto…), enteras.
            className={(() => {
              const r = ratios[images[current].url];
              const fits = current !== 0 && r != null && Math.abs(r - 0.8) / 0.8 < 0.02;
              if (fits) return "w-full h-full object-cover";
              return current === 0 ? "w-full h-full object-contain p-4 md:p-6" : "w-full h-full object-contain";
            })()}
            onLoad={(e) => {
              const im = e.currentTarget;
              if (!im.naturalWidth || !im.naturalHeight) return;
              const url = images[current].url;
              const r = im.naturalWidth / im.naturalHeight;
              setRatios((prev) => (prev[url] === r ? prev : { ...prev, [url]: r }));
            }}
            draggable={false}
          />
        )}
        {total > 1 && (
          <>
            <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
              {current + 1} / {total}
            </span>
            <button
              type="button"
              onClick={() => go(current - 1)}
              className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-2 shadow md:block"
              aria-label="Foto anterior"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => go(current + 1)}
              className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-2 shadow md:block"
              aria-label="Foto siguiente"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
      {total > 1 && (
        <div className="mt-3 flex min-w-0 gap-2 overflow-x-auto pb-1">
          {images.map((im, i) => (
            <button
              key={im.url + i}
              type="button"
              onClick={() => go(i)}
              className={`h-20 w-16 flex-shrink-0 overflow-hidden rounded-lg border-2 bg-white transition ${
                i === current ? "border-espresso" : "border-transparent opacity-70 hover:opacity-100"
              }`}
              aria-label={im.isVideo ? `Ver vídeo ${i + 1}` : `Ver foto ${i + 1}`}
            >
              {im.isVideo ? (
                <span className="relative block h-full w-full">
                  <video src={`${im.url}#t=0.5`} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[11px] text-black">▶</span>
                  </span>
                </span>
              ) : (
                <img src={im.url} alt="" className="h-full w-full object-contain" loading="lazy" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// "También te puede gustar": carrusel de hasta 8 productos. En móvil se desliza
// con el dedo (se ven 2 y un poco del siguiente); en ordenador, con flechas.
// ---------------------------------------------------------------------------
function RelatedCarousel({
  title,
  items,
}: {
  title: string;
  items: Array<{ product: ShopifyProduct; category: string }>;
}) {
  const track = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = () => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [items.length]);
  const scrollBy = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  return (
    <section className="mt-24 md:mt-32">
      <div className="mb-8 flex items-end justify-between gap-4">
        <h2 className="font-display text-3xl">{title}</h2>
        <div className="hidden gap-2 md:flex">
          <button
            type="button"
            aria-label="Anteriores"
            onClick={() => scrollBy(-1)}
            disabled={edges.start}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background transition hover:bg-muted disabled:opacity-30"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Siguientes"
            onClick={() => scrollBy(1)}
            disabled={edges.end}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background transition hover:bg-muted disabled:opacity-30"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div
        ref={track}
        onScroll={update}
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] md:mx-0 md:gap-6 md:px-0 md:scroll-px-0 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((rel) => {
          const node = rel.product.node;
          const img = node.images?.edges?.[0]?.node;
          return (
            <Link
              key={node.id}
              to={rel.category}
              className="group w-[44%] shrink-0 snap-start sm:w-[31%] md:w-[calc((100%-4.5rem)/4)]"
            >
              <div className="mb-3 aspect-[4/5] overflow-hidden rounded-xl bg-white">
                {img && (
                  <img
                    src={img.url}
                    alt={img.altText ?? node.title}
                    className="h-full w-full object-contain p-3 transition-transform duration-700 group-hover:scale-105 md:p-5"
                    loading="lazy"
                  />
                )}
              </div>
              <CardStars handle={node.handle} className="mb-1" />
              <h3 className="font-display text-base leading-tight">{node.title}</h3>
              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                <span className="whitespace-nowrap text-sm tabular-nums">
                  {formatPrice(node.priceRange.minVariantPrice.amount, node.priceRange.minVariantPrice.currencyCode)}
                </span>
                <CatalogPriceComparison product={node} />
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
