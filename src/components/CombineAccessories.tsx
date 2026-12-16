// ============================================================================
// Bloque "Combínalo": anillo MagSafe y/o funda de AirPods con el mismo diseño
// que la funda. Solo sale si en Admin se ha subido la foto correspondiente.
// El precio y el stock vienen de los productos base (anillo-magsafe y
// funda-airpods); el diseño viaja como atributo "Diseño" en el pedido.
// ============================================================================
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Check } from "lucide-react";
import { toast } from "sonner";
import { getProductByHandlePublic } from "@/lib/catalog.functions";
import { useCartStore } from "@/lib/cart";
import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { AIRPODS_HANDLE, AIRPODS_MODELS, DESIGN_ATTR_KEY, RING_HANDLE } from "@/lib/combos";

type Kind = "ring" | "airpods";

export function CombineAccessories({
  product,
  caseIsMagSafe,
}: {
  product: ShopifyProduct;
  caseIsMagSafe: boolean;
}) {
  const ringImage = product.node.ringImage;
  const airpodsImage = product.node.airpodsImage;
  const getFn = useServerFn(getProductByHandlePublic);

  const { data: ringBase } = useQuery({
    queryKey: ["combo-base", RING_HANDLE],
    queryFn: () => getFn({ data: { handle: RING_HANDLE } }),
    enabled: !!ringImage,
    staleTime: 60_000,
  });
  const { data: airpodsBase } = useQuery({
    queryKey: ["combo-base", AIRPODS_HANDLE],
    queryFn: () => getFn({ data: { handle: AIRPODS_HANDLE } }),
    enabled: !!airpodsImage,
    staleTime: 60_000,
  });

  const rows: Array<{ kind: Kind; image: string; base: ShopifyProduct }> = [];
  if (ringImage && ringBase) rows.push({ kind: "ring", image: ringImage, base: ringBase });
  if (airpodsImage && airpodsBase) rows.push({ kind: "airpods", image: airpodsImage, base: airpodsBase });
  if (rows.length === 0) return null;

  return (
    <div className="mt-8 rounded-2xl border border-[#f3c6d4] bg-[#fdf2f6] p-4 md:p-5">
      <p className="font-display text-xl">Combínalo</p>
      <p className="mb-4 text-sm text-muted-foreground">Con el mismo diseño, a juego con tu funda.</p>
      <div className="space-y-3">
        {rows.map((r) => (
          <ComboRow
            key={r.kind}
            kind={r.kind}
            image={r.image}
            base={r.base}
            design={product.node.title}
            caseIsMagSafe={caseIsMagSafe}
          />
        ))}
      </div>
    </div>
  );
}

export function ComboRow({
  kind,
  image,
  base,
  design,
  caseIsMagSafe,
}: {
  kind: Kind;
  image: string;
  base: ShopifyProduct;
  design: string;
  caseIsMagSafe: boolean;
}) {
  const addItem = useCartStore((s) => s.addItem);
  const [model, setModel] = useState("");
  const [added, setAdded] = useState(false);
  const variant = base.node.variants.edges[0]?.node;
  if (!variant) return null;

  const label = kind === "ring" ? "Anillo MagSafe" : "Funda AirPods";
  const soldOut = !variant.availableForSale;

  function add() {
    if (!variant) return;
    if (kind === "airpods" && !model) {
      toast.error("Elige tu modelo de AirPods");
      return;
    }
    const title = `${design} – ${label}`;
    addItem({
      product: {
        node: {
          ...base.node,
          title,
          images: { edges: [{ node: { url: image, altText: title } }] },
        },
      },
      variantId: variant.id,
      variantTitle: variant.title,
      price: variant.price,
      quantity: 1,
      selectedOptions: variant.selectedOptions ?? [],
      attributes: [
        { key: DESIGN_ATTR_KEY, value: design },
        ...(kind === "airpods" ? [{ key: "Modelo", value: model }] : []),
      ],
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="flex items-center gap-3 rounded-xl bg-white p-3">
      <div className="h-20 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-white">
        <img src={image} alt={`${design} – ${label}`} className="h-full w-full object-contain" loading="lazy" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-tight">{label}</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          {formatPrice(variant.price.amount, variant.price.currencyCode)}
        </p>
        {kind === "ring" && (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {caseIsMagSafe
              ? "Se pega a tu funda MagSafe."
              : "Solo se pega con funda MagSafe o iPhone sin funda."}
          </p>
        )}
        {kind === "airpods" && (
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-border bg-white px-2 py-1.5 text-[16px] leading-tight md:text-sm"
            aria-label="Modelo de AirPods"
          >
            <option value="">Elige tu modelo</option>
            {AIRPODS_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
      </div>
      <button
        type="button"
        onClick={add}
        disabled={soldOut}
        className="flex flex-shrink-0 items-center gap-1 rounded-full bg-black px-3.5 py-2 text-sm font-medium text-white disabled:bg-neutral-300"
      >
        {soldOut ? (
          "Agotado"
        ) : added ? (
          <>
            <Check className="h-4 w-4" /> Añadido
          </>
        ) : (
          <>
            <Plus className="h-4 w-4" /> Añadir
          </>
        )}
      </button>
    </div>
  );
}
