import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ShoppingBag, Minus, Plus, Trash2, Loader2, Lock } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { cartTotals, useCartStore } from "@/lib/cart";
import { MULTI_CASE_DISCOUNT_PERCENT } from "@/lib/pricing";
import { formatPrice } from "@/lib/shopify";
import { useDirectCheckout } from "@/lib/direct-checkout";
import { useWheelDiscount } from "@/lib/wheel-discount";
import { CartSuggestions } from "@/components/CartSuggestions";
import { CHRISTMAS_NOTE, showChristmasNote } from "@/lib/delivery";
import { DeliveryCountdown, GiftProtector, RewardsProgress, useGiftAutoRemove } from "@/components/CartRewards";

export function CartDrawer() {
  const { items, isOpen, setOpen, updateQuantity, removeItem } = useCartStore();
  const navigate = useNavigate();

  const totalItems = items.reduce((s, i) => s + i.quantity, 0);
  const currency = items[0]?.price.currencyCode ?? "EUR";
  // Subtotal calculado con las líneas locales: sube/baja al instante.
  // Descuento de la ruleta (si tiene uno sin caducar): se ve aquí y va al pago.
  const wheel = useWheelDiscount(isOpen && items.length > 0);
  const totals = cartTotals(items, wheel?.percent ?? 0);
  const subtotal = totals.subtotalCents / 100;
  const total = totals.totalCents / 100;
  useGiftAutoRemove(items, totals.caseCount);

  // "Finalizar compra": directo a la pantalla de pago de Stripe (envío a domicilio).
  const { go: payNow, loading: paying } = useDirectCheckout();
  // Recoger en tienda o código de descuento: nuestra página de /checkout.
  const handleCheckout = (pickup = false) => {
    try {
      if (pickup) sessionStorage.setItem("kasea_pickup", "1");
    } catch {
      /* sin sessionStorage */
    }
    setOpen(false);
    navigate({ to: "/checkout" });
  };

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative rounded-full hover:bg-secondary" aria-label="Abrir carrito">
          <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
          {totalItems > 0 && (
            <Badge className="absolute -top-1 -right-1 h-5 min-w-5 rounded-full px-1 flex items-center justify-center text-[10px] bg-espresso text-ivory">
              {totalItems}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-lg flex flex-col h-full bg-ivory p-0">
        <SheetHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b">
          <SheetTitle className="font-display text-2xl">Tu bolsa</SheetTitle>
          <p className="text-sm text-muted-foreground">
            {totalItems === 0 ? "Tu bolsa está vacía" : `${totalItems} artículo${totalItems !== 1 ? "s" : ""}`}
          </p>
        </SheetHeader>
        <div className="flex flex-col flex-1 min-h-0">
          {items.length === 0 ? (
            <div className="flex-1 flex items-center justify-center px-6">
              <div className="text-center">
                <ShoppingBag className="h-10 w-10 text-muted-foreground mx-auto mb-4" strokeWidth={1} />
                <p className="text-muted-foreground">Descubre nuestra colección</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="mb-5 space-y-3">
                  {showChristmasNote() && (
                    <p className="text-center text-xs text-muted-foreground">🎄 {CHRISTMAS_NOTE}</p>
                  )}
                  <DeliveryCountdown hasCustom={items.some((i) => !!i.customDesignId)} />
                  <RewardsProgress caseCount={totals.caseCount} />
                  <GiftProtector items={items} caseCount={totals.caseCount} />
                </div>
                <div className="space-y-6">
                  {items.map((item) => {
                    const img = item.product.node.images?.edges?.[0]?.node;
                    return (
                      <div key={item.lineId ?? item.variantId} className="flex gap-4">
                        <div className="w-20 h-24 bg-sand/40 rounded-sm overflow-hidden flex-shrink-0">
                          {img && <img src={img.url} alt={img.altText ?? item.product.node.title} className="w-full h-full object-cover" />}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <h4 className="font-display text-lg leading-tight truncate">{item.product.node.title}</h4>
                            {item.selectedOptions.length > 0 && item.selectedOptions[0]?.value !== "Default Title" && (
                              <p className="text-xs text-muted-foreground mt-1">
                                {item.selectedOptions.map((o) => o.value).join(" · ")}
                              </p>
                            )}
                            {item.attributes && item.attributes.length > 0 && (
                              <div className="mt-1 space-y-1">
                                <p className="text-espresso text-xs font-medium">
                                  {item.attributes
                                    .filter((a) => !a.value.startsWith("http"))
                                    .map((a) => `${a.key}: ${a.value}`)
                                    .join(" · ")}
                                </p>
                                {item.attributes
                                  .filter((a) => a.value.startsWith("http"))
                                  .map((a) => (
                                    <a
                                      key={a.key}
                                      href={a.value}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-muted-foreground block text-xs underline"
                                    >
                                      Ver {a.key.toLowerCase()}
                                    </a>
                                  ))}
                              </div>
                            )}

                            <p className="text-sm mt-1">{formatPrice(item.price.amount, item.price.currencyCode)}</p>
                          </div>
                          <div className="flex items-center justify-between mt-2">
                            <div className="flex items-center border border-border rounded-sm">
                              <button onClick={() => updateQuantity(item.lineId, item.quantity - 1)} className="p-1.5 hover:bg-secondary transition-colors" aria-label="Disminuir">
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="w-8 text-center text-sm">{item.quantity}</span>
                              <button onClick={() => updateQuantity(item.lineId, item.quantity + 1)} className="p-1.5 hover:bg-secondary transition-colors" aria-label="Aumentar">
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <button onClick={() => removeItem(item.lineId)} className="text-xs text-muted-foreground hover:text-espresso underline underline-offset-2" aria-label="Eliminar">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                </div>
                <CartSuggestions />
              </div>
              <div className="flex-shrink-0 space-y-2.5 px-6 py-4 border-t bg-ivory">
                {/* El subtotal solo sale cuando hay descuentos que explicar. */}
                {(totals.promoCents > 0 || totals.giftCents > 0 || !!wheel) && (
                  <div className="flex justify-between items-baseline text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="tabular-nums">{formatPrice(subtotal, currency)}</span>
                  </div>
                )}
                {wheel && totals.codeDiscountCents > 0 && (
                  <div className="flex justify-between items-baseline text-sm text-emerald-700">
                    <span>
                      Descuento {wheel.code} · −{wheel.percent} %
                    </span>
                    <span className="tabular-nums">−{formatPrice(totals.codeDiscountCents / 100, currency)}</span>
                  </div>
                )}
                {totals.promoCents > 0 && (
                  <div className="flex justify-between items-baseline text-sm text-espresso">
                    <span>2.ª funda (−{MULTI_CASE_DISCOUNT_PERCENT} %)</span>
                    <span className="tabular-nums">−{formatPrice(totals.promoCents / 100, currency)}</span>
                  </div>
                )}
                {totals.giftCents > 0 && (
                  <div className="flex justify-between items-baseline text-sm text-espresso">
                    <span>Protector de regalo</span>
                    <span className="tabular-nums">−{formatPrice(totals.giftCents / 100, currency)}</span>
                  </div>
                )}
                <div
                  className={`flex justify-between items-baseline ${
                    totals.promoCents > 0 || totals.giftCents > 0 || wheel ? "pt-2 border-t" : ""
                  }`}
                >
                  <span className="text-sm eyebrow">Total</span>
                  <span className="text-xl font-display tabular-nums">{formatPrice(total, currency)}</span>
                </div>
                <Button
                  onClick={() => payNow(wheel?.code ?? null)}
                  disabled={paying}
                  className="w-full h-12 rounded-none bg-espresso text-ivory hover:bg-espresso/90 tracking-wide"
                >
                  {paying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
                  Finalizar compra · {formatPrice(total, currency)}
                </Button>
                <p className="text-center text-[11px] text-muted-foreground">
                  {totals.caseCount > 0 ? "Envío gratis 24/48 h" : "Envío a domicilio 24/48 h"} · Apple Pay, PayPal o
                  tarjeta
                </p>
                <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => handleCheckout(true)}
                    className="underline underline-offset-4 hover:text-espresso"
                  >
                    Recoger en tienda
                  </button>
                  <span aria-hidden>·</span>
                  <button
                    type="button"
                    onClick={() => handleCheckout(false)}
                    className="underline underline-offset-4 hover:text-espresso"
                  >
                    ¿Tienes un código?
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
