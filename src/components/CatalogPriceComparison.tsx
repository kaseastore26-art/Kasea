import { formatPrice, type ShopifyProduct } from "@/lib/shopify";
import { isCaseProduct } from "@/lib/pricing";
import { catalogPriceComparison } from "./catalog-price-display";

interface Props {
  product: ShopifyProduct["node"];
  amount?: string;
  currencyCode?: string;
  magsafe?: boolean;
  detail?: boolean;
}

/** Únicamente añade el precio anterior y el ahorro al precio real ya mostrado. */
export function CatalogPriceComparison({
  product,
  amount = product.priceRange.minVariantPrice.amount,
  currencyCode = product.priceRange.minVariantPrice.currencyCode,
  magsafe = false,
  detail = false,
}: Props) {
  if (currencyCode !== "EUR" || !isCaseProduct(product.tags)) return null;
  const comparison = catalogPriceComparison(product.title, amount, magsafe);
  if (!comparison) return null;

  const previous = formatPrice(comparison.previousCents / 100, currencyCode);
  const savings = comparison.savingsCents / 100;
  return (
    <>
      <span className={`${detail ? "text-sm" : "text-xs"} whitespace-nowrap font-normal text-muted-foreground line-through`} aria-label={`Precio anterior: ${previous}`}>
        {previous}
      </span>
      {detail ? (
        <span className="whitespace-nowrap rounded-full bg-[#6b1424] px-3 py-1 text-xs font-semibold text-white">Ahorras {formatPrice(savings, currencyCode)}</span>
      ) : (
        <span className="whitespace-nowrap text-[10px] font-semibold text-amber-800">−{new Intl.NumberFormat("es-ES", { style: "currency", currency: currencyCode, minimumFractionDigits: 0 }).format(savings)}</span>
      )}
    </>
  );
}
