// ============================================================================
// Parte de arriba del carrito:
//   - Cuenta atrás de envío ("Pídelo en 3 h 20 min y recíbelo entre…").
//   - Barra de progreso: 1 funda = envío gratis · 2 = 2.ª con −10 % ·
//     3 = protector de pantalla de regalo (con selector de modelo).
// El precio del regalo lo decide la regla de pricing.ts (también en el
// servidor); aquí solo se muestra y se añade el protector.
// ============================================================================
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Truck, Tag, Gift, Plus } from "lucide-react";
import { toast } from "sonner";
import { getProductsPublic } from "@/lib/catalog.functions";
import { useCartStore, type CartItem } from "@/lib/cart";
import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { PHONE_MODELS } from "@/lib/phone-models";
import {
  GIFT_ATTR_KEY,
  GIFT_ATTR_VALUE,
  GIFT_MIN_CASES,
  MULTI_CASE_DISCOUNT_PERCENT,
  MULTI_CASE_PROMO_ON,
  isScreenProtector,
} from "@/lib/pricing";
import { DELIVERY_COUNTDOWN_ON, formatCountdown, shipCountdown } from "@/lib/delivery";

/** El dorado de la marca (el mismo del "ENVÍO GRATIS" de las fichas). */
const GOLD = "var(--gold)";

// ---------------------------------------------------------------------------
// Cuenta atrás
// ---------------------------------------------------------------------------
export function DeliveryCountdown({ hasCustom = false }: { hasCustom?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!DELIVERY_COUNTDOWN_ON || !now) return null;
  const p = shipCountdown(now);
  // Las personalizadas se imprimen bajo pedido: no prometemos "sale hoy" con reloj.
  const timer = !hasCustom && p.secondsLeft != null;
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-[#ead7d0] bg-[#f6ece8] px-3 py-2.5 text-xs text-espresso">
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: "#6b1424" }}>
        <Truck className="h-4 w-4 text-white" strokeWidth={1.75} />
      </span>
      <p className="leading-snug">
        {timer ? (
          <>
            Pídelo en <strong className="font-extrabold tabular-nums text-[#d0122a]">{formatCountdown(p.secondsLeft!)}</strong> y{" "}
            <strong className="font-semibold">sale {p.ships}</strong>
            <br />
          </>
        ) : hasCustom ? null : (
          <>
            Pídelo ahora y <strong className="font-semibold">sale {p.ships}</strong>
            <br />
          </>
        )}
        Recíbelo el <strong className="font-semibold">{p.from} – {p.to}</strong>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barra de progreso
// ---------------------------------------------------------------------------
export function RewardsProgress({ caseCount }: { caseCount: number }) {
  const steps = [
    { icon: Truck, label: "Envío gratis", at: 1 },
    ...(MULTI_CASE_PROMO_ON ? [{ icon: Tag, label: `2.ª funda −${MULTI_CASE_DISCOUNT_PERCENT} %`, at: 2 }] : []),
    ...(GIFT_MIN_CASES > 0 ? [{ icon: Gift, label: `${GIFT_MIN_CASES} fundas: protector gratis`, at: GIFT_MIN_CASES }] : []),
  ];
  if (steps.length < 2) return null;

  const reached = steps.filter((s) => caseCount >= s.at).length;
  // Relleno de la línea: de un círculo al siguiente.
  const fill = reached <= 1 ? 0 : (reached - 1) / (steps.length - 1);

  let headline: ReactNode;
  if (caseCount === 0) headline = <>Añade una funda y el envío es gratis</>;
  else if (MULTI_CASE_PROMO_ON && caseCount === 1)
    headline = (
      <>
        Añade otra funda: <span className="font-semibold">la 2.ª con −{MULTI_CASE_DISCOUNT_PERCENT} %</span>
      </>
    );
  else if (GIFT_MIN_CASES > 0 && caseCount < GIFT_MIN_CASES) {
    const left = GIFT_MIN_CASES - caseCount;
    headline = (
      <>
        Añade {left} funda{left > 1 ? "s" : ""} más y te regalamos el{" "}
        <span className="font-semibold">protector de cristal</span>
      </>
    );
  } else headline = <>Tienes todas las ventajas de tu pedido</>;

  return (
    <div className="rounded-md bg-secondary/50 px-4 pb-3 pt-3.5">
      <p className="mb-3.5 text-center text-sm text-espresso">{headline}</p>
      <div className="relative mx-5 h-9">
        <div className="absolute left-0 right-0 top-[17px] h-0.5 bg-border" />
        <div
          className="absolute left-0 top-[17px] h-0.5 transition-[width] duration-700 ease-out"
          style={{ width: `${fill * 100}%`, background: GOLD }}
        />
        {steps.map((s, i) => {
          const on = caseCount >= s.at;
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="absolute top-0 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border transition-colors duration-500"
              style={{
                left: `${(i / (steps.length - 1)) * 100}%`,
                background: on ? GOLD : "white",
                borderColor: on ? GOLD : "var(--border)",
                color: on ? "white" : "#9a9a9a",
              }}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 grid text-center text-[11px] leading-tight" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
        {steps.map((s) => (
          <span key={s.label} className={caseCount >= s.at ? "text-espresso" : "text-muted-foreground"}>
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Regalo: protector de pantalla (al llegar a GIFT_MIN_CASES fundas)
// ---------------------------------------------------------------------------
function attr(item: CartItem, key: string) {
  return item.attributes?.find((a) => a.key === key)?.value;
}

/**
 * Si el carrito baja de GIFT_MIN_CASES fundas, el protector añadido COMO REGALO
 * se quita solo (para no cobrárselo sin que se dé cuenta). Va en CartDrawer,
 * que está siempre montado.
 */
export function useGiftAutoRemove(items: CartItem[], caseCount: number) {
  const removeItem = useCartStore((s) => s.removeItem);
  const eligible = GIFT_MIN_CASES > 0 && caseCount >= GIFT_MIN_CASES;
  useEffect(() => {
    if (eligible) return;
    const gifts = items.filter((i) => attr(i, GIFT_ATTR_KEY) === GIFT_ATTR_VALUE);
    if (gifts.length === 0) return;
    gifts.forEach((i) => removeItem(i.lineId));
    toast.message("Protector de regalo quitado", { description: `El regalo es con ${GIFT_MIN_CASES} fundas.` });
  }, [eligible, items, removeItem]);
}

export function GiftProtector({ items, caseCount }: { items: CartItem[]; caseCount: number }) {
  const addItem = useCartStore((s) => s.addItem);
  const productsFn = useServerFn(getProductsPublic);
  const eligible = GIFT_MIN_CASES > 0 && caseCount >= GIFT_MIN_CASES;

  const { data: products = [] } = useQuery({
    queryKey: ["products-public"],
    queryFn: () => productsFn() as Promise<ShopifyProduct[]>,
    staleTime: 5 * 60_000,
    enabled: eligible,
  });

  const lastModel = [...items].reverse().map((i) => attr(i, "Modelo")).find(Boolean) ?? "";
  const [model, setModel] = useState(lastModel);
  useEffect(() => {
    if (!model && lastModel) setModel(lastModel);
  }, [lastModel, model]);

  if (!eligible) return null;

  const alreadyHas = items.some((i) => isScreenProtector(i.product?.node?.tags, i.product?.node?.title));
  if (alreadyHas) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm text-espresso" style={{ borderColor: GOLD }}>
        <Gift className="h-4 w-4 flex-shrink-0" style={{ color: GOLD }} strokeWidth={1.75} />
        Tu protector de cristal va de regalo.
      </div>
    );
  }

  const protector = products.find((p) => isScreenProtector(p.node.tags, p.node.title));
  if (!protector) return null;
  const variant = protector.node.variants.edges[0]?.node;
  if (!variant) return null;
  const soldOut = !variant.availableForSale && (variant.quantityAvailable ?? 0) <= 0;
  const img = protector.node.images.edges[0]?.node;
  const models = PHONE_MODELS["iPhone"];

  function add() {
    if (!variant || !protector) return;
    if (!model) {
      toast.error("Elige el modelo de tu iPhone");
      return;
    }
    addItem({
      product: protector,
      variantId: variant.id,
      variantTitle: variant.title,
      price: variant.price,
      quantity: 1,
      selectedOptions: variant.selectedOptions ?? [],
      attributes: [
        { key: "Marca", value: "iPhone" },
        { key: "Modelo", value: model },
        { key: GIFT_ATTR_KEY, value: GIFT_ATTR_VALUE },
      ],
    });
    toast.success("Protector de regalo añadido", { description: model });
  }

  return (
    <div className="rounded-xl border bg-white p-3" style={{ borderColor: GOLD }}>
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-espresso">
        <Gift className="h-4 w-4" style={{ color: GOLD }} strokeWidth={1.75} />
        Tu protector de cristal de regalo
      </div>
      <div className="flex items-center gap-3">
        <div className="h-16 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-sand/40">
          {img && <img src={img.url} alt="" className="h-full w-full object-cover" loading="lazy" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm tabular-nums">
            <span className="mr-1.5 text-muted-foreground line-through">
              {formatPrice(variant.price.amount, variant.price.currencyCode)}
            </span>
            <span className="font-semibold">Gratis</span>
          </p>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="mt-1.5 w-full max-w-[11rem] rounded-lg border border-border bg-white px-2 py-1 text-[16px] leading-tight md:text-xs"
            aria-label="Modelo de iPhone para el protector"
          >
            <option value="">Elige tu modelo</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={soldOut}
          className="flex flex-shrink-0 items-center gap-1 rounded-full bg-black px-3.5 py-2 text-sm font-medium text-white disabled:bg-neutral-300"
        >
          {soldOut ? (
            "Agotado"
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

