// ============================================================================
// Sugerencias dentro del carrito (para subir el ticket medio):
//   1) "Combínalo con tu funda": anillo MagSafe y funda de AirPods con el mismo
//      diseño que la funda del carrito (solo si en Admin tiene esas fotos).
//   2) "Completa tu pack": fundas más vendidas, para el MISMO iPhone (y el
//      mismo tipo, normal o MagSafe) que la funda del carrito. Se añaden con
//      un toque, sin salir del carrito. Si ese modelo no tiene stock, no sale.
// ============================================================================
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Check, ChevronLeft, ChevronRight, ChevronDown, Search, LayoutGrid } from "lucide-react";
import { toast } from "sonner";
import { getBestSellingPublic, getProductByHandlePublic } from "@/lib/catalog.functions";
import { getCaseStockByTypePublic } from "@/lib/case-stock.functions";
import { isCaseItem, useCartStore, type CartItem } from "@/lib/cart";
import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { AIRPODS_HANDLE, DESIGN_ATTR_KEY, RING_HANDLE } from "@/lib/combos";
import { ComboRow } from "@/components/CombineAccessories";
import { PHONE_MODELS } from "@/lib/phone-models";
import {
  CASE_TYPE_KEY,
  MAGSAFE_EXTRA_CENTS,
  MAGSAFE_VALUE,
  MULTI_CASE_DISCOUNT_PERCENT,
  MULTI_CASE_PROMO_ON,
  addCentsToAmount,
  applyPercentDiscount,
  isCaseProduct,
  isMagSafeAttrs,
} from "@/lib/pricing";

const PACK_SIZE = 4;
/** De entre cuántas más vendidas sale la 1.ª sugerencia. */
const BEST_POOL = 3;
/** De entre cuántas más nuevas salen las demás. */
const NEW_POOL = 8;

// Semilla fija mientras la página está abierta: las sugerencias no "saltan"
// mientras el cliente mira el carrito, pero cambian al recargar o volver.
const PAGE_SEED = Math.floor(Math.random() * 2 ** 31);

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 1 de las más vendidas (rotando entre las primeras) + las demás entre las más nuevas. */
function pickPack(bestSelling: ShopifyProduct[]): ShopifyProduct[] {
  if (bestSelling.length === 0) return [];
  const best = bestSelling[PAGE_SEED % Math.min(BEST_POOL, bestSelling.length)];
  const newest = bestSelling
    .filter((p) => p.node.id !== best.node.id)
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => {
      const ta = a.p.node.createdAt ? Date.parse(a.p.node.createdAt) : 0;
      const tb = b.p.node.createdAt ? Date.parse(b.p.node.createdAt) : 0;
      return tb - ta || a.idx - b.idx;
    })
    .slice(0, NEW_POOL)
    .map((x) => x.p);
  return [best, ...seededShuffle(newest, PAGE_SEED).slice(0, PACK_SIZE - 1)];
}

function attr(item: CartItem, key: string): string | undefined {
  return item.attributes?.find((a) => a.key === key)?.value;
}

export function CartSuggestions() {
  const items = useCartStore((s) => s.items);
  const cases = items.filter(isCaseItem);
  if (cases.length === 0) return null;

  // La funda más reciente del carrito (no personalizada) manda.
  const designCase = [...cases].reverse().find(
    (i) => !i.customDesignId && (i.product.node.ringImage || i.product.node.airpodsImage),
  );
  const modelCase = [...cases].reverse().find((i) => !!attr(i, "Modelo"));

  return (
    <div className="mt-8 space-y-8">
      {designCase && <CombineInCart caseItem={designCase} items={items} />}
      {modelCase && <PackSuggestions key={attr(modelCase, "Modelo")} modelCase={modelCase} items={items} caseCount={cases.reduce((n, i) => n + i.quantity, 0)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1) Combínalo con tu funda
// ---------------------------------------------------------------------------
function CombineInCart({ caseItem, items }: { caseItem: CartItem; items: CartItem[] }) {
  const node = caseItem.product.node;
  const design = node.title;
  const getFn = useServerFn(getProductByHandlePublic);
  const { data: ringBase } = useQuery({
    queryKey: ["combo-base", RING_HANDLE],
    queryFn: () => getFn({ data: { handle: RING_HANDLE } }),
    enabled: !!node.ringImage,
    staleTime: 60_000,
  });
  const { data: airpodsBase } = useQuery({
    queryKey: ["combo-base", AIRPODS_HANDLE],
    queryFn: () => getFn({ data: { handle: AIRPODS_HANDLE } }),
    enabled: !!node.airpodsImage,
    staleTime: 60_000,
  });

  // Ya está en el carrito ese accesorio con este diseño → no se vuelve a sugerir.
  const inCart = (base?: ShopifyProduct | null) => {
    const vid = base?.node.variants.edges[0]?.node.id;
    return !!vid && items.some((i) => i.variantId === vid && attr(i, DESIGN_ATTR_KEY) === design);
  };

  const rows: Array<{ kind: "ring" | "airpods"; image: string; base: ShopifyProduct }> = [];
  if (node.ringImage && ringBase && !inCart(ringBase)) rows.push({ kind: "ring", image: node.ringImage, base: ringBase });
  if (node.airpodsImage && airpodsBase && !inCart(airpodsBase))
    rows.push({ kind: "airpods", image: node.airpodsImage, base: airpodsBase });
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#f3c6d4] bg-[#fdf2f6] p-4">
      <p className="font-display text-lg leading-tight">Combínalo con tu funda</p>
      <p className="mb-3 text-xs text-muted-foreground">Con el mismo diseño: {design}</p>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <ComboRow
            key={r.kind}
            kind={r.kind}
            image={r.image}
            base={r.base}
            design={design}
            caseIsMagSafe={isMagSafeAttrs(caseItem.attributes)}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2) Completa tu pack: fundas más vendidas para el mismo iPhone
// ---------------------------------------------------------------------------
function PackSuggestions({
  modelCase,
  items,
  caseCount,
}: {
  modelCase: CartItem;
  items: CartItem[];
  caseCount: number;
}) {
  const cartModel = attr(modelCase, "Modelo")!;
  const magsafe = isMagSafeAttrs(modelCase.attributes);
  const bestFn = useServerFn(getBestSellingPublic);
  const stockFn = useServerFn(getCaseStockByTypePublic);
  // Fila de tarjetas: en el ordenador se pasa con flechas; en el móvil, con el dedo.
  const rowRef = useRef<HTMLDivElement>(null);
  // "Ver todas las fundas": se despliegan aquí mismo, sin salir del carrito.
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const allRef = useRef<HTMLDivElement>(null);
  const scrollRow = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(200, el.clientWidth * 0.8), behavior: "smooth" });
  };

  const { data: best = [] } = useQuery({
    queryKey: ["best-selling"],
    queryFn: () => bestFn() as Promise<ShopifyProduct[]>,
    staleTime: 5 * 60_000,
  });
  const { data: stockByType } = useQuery({
    queryKey: ["case-stock-by-type"],
    queryFn: () => stockFn(),
    staleTime: 30_000,
  });
  if (!stockByType) return null;

  // Unidades que quedan de un modelo (de este tipo), descontando las del carrito.
  const available = (m: string, ms: boolean) =>
    Number(((ms ? stockByType.magsafe : stockByType.normal) ?? {})[m] ?? 0) -
    items
      .filter((i) => isCaseItem(i) && attr(i, "Modelo") === m && isMagSafeAttrs(i.attributes) === ms)
      .reduce((n, i) => n + i.quantity, 0);

  const models = PHONE_MODELS["iPhone"].includes(cartModel)
    ? PHONE_MODELS["iPhone"]
    : [cartModel, ...PHONE_MODELS["iPhone"]];

  const inCartIds = new Set(items.map((i) => i.product.node.id));
  const picks = pickPack(
    // El stock de las fundas va por modelo, no por diseño.
    best.filter((p) => isCaseProduct(p.node.tags) && !inCartIds.has(p.node.id) && p.node.variants.edges.length > 0),
  );
  if (picks.length === 0) return null;

  // Todas las fundas (menos las que ya están en el carrito), con buscador.
  const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const allCases = best
    .filter((p) => isCaseProduct(p.node.tags) && !inCartIds.has(p.node.id) && p.node.variants.edges.length > 0)
    .sort((a, b) => a.node.title.localeCompare(b.node.title, "es"));
  const q = norm(query.trim());
  const shownAll = q ? allCases.filter((p) => norm(p.node.title).includes(q)) : allCases;
  const toggleAll = () => {
    setShowAll((v) => {
      if (!v) setTimeout(() => allRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return !v;
    });
  };

  const showSecondPrice = MULTI_CASE_PROMO_ON && caseCount === 1;
  const subtitle = [
    showSecondPrice ? `La 2.ª funda con −${MULTI_CASE_DISCOUNT_PERCENT} %` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    // Zona separada de lo que ya está en la bolsa: tarjetas pequeñas en fila
    // que se deslizan de lado (escaparate), no filas como las del pedido.
    <div className="border-t border-border pt-6">
      <p className="font-display text-lg leading-tight">Añade otra a tu pack</p>
      {subtitle ? (
        <p className="mb-3 text-xs text-muted-foreground">{subtitle}</p>
      ) : (
        <div className="mb-3" />
      )}
      <div className="relative">
        <button
          type="button"
          onClick={() => scrollRow(-1)}
          className="absolute -left-3 top-1/3 z-10 hidden h-9 w-9 items-center justify-center rounded-full border border-border bg-white text-espresso shadow-sm hover:bg-secondary md:flex"
          aria-label="Ver fundas anteriores"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => scrollRow(1)}
          className="absolute -right-3 top-1/3 z-10 hidden h-9 w-9 items-center justify-center rounded-full border border-border bg-white text-espresso shadow-sm hover:bg-secondary md:flex"
          aria-label="Ver más fundas"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      <div
        ref={rowRef}
        className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {picks.map((p) => (
          <PackRow
            key={p.node.id}
            product={p}
            defaultModel={cartModel}
            models={models}
            available={available}
            defaultMagsafe={magsafe}
            cartUnitCents={Math.round(parseFloat(modelCase.price.amount) * 100)}
            showSecondPrice={showSecondPrice}
          />
        ))}
      </div>
      </div>

      {/* Botón negro: abre todas las fundas aquí mismo, sin salir del carrito */}
      <button
        type="button"
        onClick={toggleAll}
        aria-expanded={showAll}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-black px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        <LayoutGrid className="h-4 w-4" />
        {showAll ? "Ocultar fundas" : `¿No te convence? Ver todas las fundas (${allCases.length})`}
        <ChevronDown className={`h-4 w-4 transition-transform ${showAll ? "rotate-180" : ""}`} />
      </button>

      {showAll && (
        <div ref={allRef} className="mt-4 scroll-mt-4">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar funda por nombre…"
              aria-label="Buscar funda por nombre"
              className="w-full rounded-full border border-border bg-white py-2 pl-9 pr-3 text-[16px] md:text-sm"
            />
          </div>
          {shownAll.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay ninguna funda con ese nombre.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {shownAll.map((p) => (
                <PackRow
                  key={p.node.id}
                  product={p}
                  defaultModel={cartModel}
                  models={models}
                  available={available}
                  defaultMagsafe={magsafe}
                  cartUnitCents={Math.round(parseFloat(modelCase.price.amount) * 100)}
                  showSecondPrice={showSecondPrice}
                  inGrid
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PackRow({
  product,
  defaultModel,
  models,
  available,
  defaultMagsafe,
  cartUnitCents,
  showSecondPrice,
  inGrid = false,
}: {
  inGrid?: boolean;
  product: ShopifyProduct;
  defaultModel: string;
  models: string[];
  available: (model: string, magsafe: boolean) => number;
  defaultMagsafe: boolean;
  /** Precio de la funda que ya está en el carrito (para calcular la 2.ª). */
  cartUnitCents: number;
  showSecondPrice: boolean;
}) {
  const addItem = useCartStore((s) => s.addItem);
  const [added, setAdded] = useState(false);
  // Cada funda con su propio modelo: por defecto, el de la funda del carrito.
  const [model, setModel] = useState(defaultModel);
  // Normal o MagSafe: por defecto, el mismo tipo que la funda del carrito.
  const [magsafe, setMagsafe] = useState(defaultMagsafe);
  const variant = product.node.variants.edges[0]?.node;
  if (!variant) return null;

  const soldOut = available(model, magsafe) <= 0;
  const amount = addCentsToAmount(variant.price.amount, magsafe ? MAGSAFE_EXTRA_CENTS : 0);
  const unitCents = Math.round(parseFloat(amount) * 100);
  // El descuento de la 2.ª funda se aplica a la más barata de las dos: lo que
  // se ahorra se muestra en el precio de esta funda.
  const cheaper = Math.min(unitCents, cartUnitCents || unitCents);
  const secondCents = unitCents - (cheaper - applyPercentDiscount(cheaper, MULTI_CASE_DISCOUNT_PERCENT));
  const img = product.node.images.edges[0]?.node;

  function add() {
    if (!variant || soldOut) return;
    addItem({
      product,
      variantId: variant.id,
      variantTitle: variant.title,
      price: { ...variant.price, amount },
      quantity: 1,
      selectedOptions: variant.selectedOptions ?? [],
      attributes: [
        { key: "Marca", value: "iPhone" },
        { key: "Modelo", value: model },
        ...(magsafe ? [{ key: CASE_TYPE_KEY, value: MAGSAFE_VALUE }] : []),
      ],
    });
    const fbq = (window as any).fbq;
    if (typeof fbq === "function") {
      fbq("track", "AddToCart", {
        content_ids: [variant.id],
        content_type: "product",
        content_name: product.node.title,
        value: Number(amount),
        currency: variant.price.currencyCode,
        contents: [{ id: variant.id, quantity: 1 }],
      });
    }
    toast.success("Funda añadida", {
      description: `${product.node.title} · ${model}${magsafe ? " · MagSafe" : ""}`,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  // Los desplegables van a 16 px en el móvil: con menos, el iPhone hace zoom
  // a toda la página al tocarlos.
  const selectCls =
    "w-full rounded-md border border-border bg-white px-1.5 py-0.5 text-[16px] leading-tight md:text-xs";

  return (
    <div
      className={`flex flex-col rounded-lg border border-border bg-white p-2 ${inGrid ? "w-full" : "w-[9.5rem] flex-shrink-0 snap-start"}`}
    >
      <div className="mb-1.5 flex h-24 w-full items-center justify-center overflow-hidden rounded-md bg-white">
        {img && <img src={img.url} alt={img.altText ?? product.node.title} className="h-full w-auto object-contain" loading="lazy" />}
      </div>
      <p className="truncate text-[13px] font-medium leading-tight">{product.node.title}</p>
      {showSecondPrice ? (
        <p className="mb-1.5 text-[13px] tabular-nums">
          <span className="mr-1 text-[11px] text-muted-foreground line-through">
            {formatPrice(amount, variant.price.currencyCode)}
          </span>
          <span className="font-semibold">{formatPrice(secondCents / 100, variant.price.currencyCode)}</span>
        </p>
      ) : (
        <p className="mb-1.5 text-[13px] tabular-nums text-muted-foreground">{formatPrice(amount, variant.price.currencyCode)}</p>
      )}
      <div className="mt-auto space-y-1">
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className={selectCls}
          aria-label={`Modelo de iPhone para ${product.node.title}`}
        >
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={magsafe ? "magsafe" : "normal"}
          onChange={(e) => setMagsafe(e.target.value === "magsafe")}
          className={selectCls}
          aria-label={`Tipo de funda para ${product.node.title}`}
        >
          <option value="normal">Normal</option>
          <option value="magsafe">MagSafe</option>
        </select>
        <button
          type="button"
          onClick={add}
          disabled={soldOut}
          className="flex w-full items-center justify-center gap-1 rounded-full border border-espresso px-2 py-1 text-[13px] font-medium text-espresso transition-colors hover:bg-espresso hover:text-ivory disabled:border-border disabled:text-muted-foreground disabled:hover:bg-transparent"
        >
          {soldOut ? (
            "Agotado"
          ) : added ? (
            <>
              <Check className="h-4 w-4" /> Añadida
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" /> Añadir
            </>
          )}
        </button>
      </div>
    </div>
  );
}
