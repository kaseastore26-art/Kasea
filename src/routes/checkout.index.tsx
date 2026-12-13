import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ShoppingBag, ArrowLeft, Truck, Lock, Loader2, Store, CreditCard, Banknote, Tag, X, Gift } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cartTotals, useCartStore } from "@/lib/cart";
import { formatPrice } from "@/lib/shopify";
import { createCheckoutSession, createCashPickupOrder } from "@/lib/checkout.functions";
import { getShopSettingsPublic } from "@/lib/catalog.functions";
import { validateDiscountCode } from "@/lib/discount.functions";
import {
  BALEARES_SHIPPING_CENTS,
  DEFAULT_SHIPPING_SETTINGS,
  FREE_SHIPPING_IN_BALEARES,
  HOME_DELIVERY_LABEL,
  MULTI_CASE_DISCOUNT_PERCENT,
  MULTI_CASE_PROMO_ON,
  NACEX_POINT_ENABLED,
  computeShippingCents,
  isBalearesPostalCode,
  qualifiesForFreeShipping,
  type DeliveryMethod,
  type ShippingSettings,
} from "@/lib/pricing";

// Provincia a partir de los 2 primeros dígitos del código postal.
const PROVINCES: Record<string, string> = {
  "01": "Álava", "02": "Albacete", "03": "Alicante", "04": "Almería", "05": "Ávila", "06": "Badajoz",
  "07": "Islas Baleares", "08": "Barcelona", "09": "Burgos", "10": "Cáceres", "11": "Cádiz", "12": "Castellón",
  "13": "Ciudad Real", "14": "Córdoba", "15": "A Coruña", "16": "Cuenca", "17": "Girona", "18": "Granada",
  "19": "Guadalajara", "20": "Gipuzkoa", "21": "Huelva", "22": "Huesca", "23": "Jaén", "24": "León",
  "25": "Lleida", "26": "La Rioja", "27": "Lugo", "28": "Madrid", "29": "Málaga", "30": "Murcia",
  "31": "Navarra", "32": "Ourense", "33": "Asturias", "34": "Palencia", "35": "Las Palmas", "36": "Pontevedra",
  "37": "Salamanca", "38": "Santa Cruz de Tenerife", "39": "Cantabria", "40": "Segovia", "41": "Sevilla",
  "42": "Soria", "43": "Tarragona", "44": "Teruel", "45": "Toledo", "46": "Valencia", "47": "Valladolid",
  "48": "Bizkaia", "49": "Zamora", "50": "Zaragoza", "51": "Ceuta", "52": "Melilla",
};
const provinceFromPostalCode = (cp: string) => (/^\d{5}$/.test(cp) ? PROVINCES[cp.slice(0, 2)] : undefined);

// Aviso de Navidad: se muestra hasta el 25 de diciembre (sin prometer fecha de entrega).
function showChristmasNote(now = new Date()) {
  const m = now.getMonth();
  const d = now.getDate();
  return (m === 10 && d >= 15) || (m === 11 && d <= 24);
}

export const Route = createFileRoute("/checkout/")({
  head: () => ({
    meta: [
      { title: "Finalizar compra — Kasea Store" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const items = useCartStore((s) => s.items);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const startCheckout = useServerFn(createCheckoutSession);
  const startCash = useServerFn(createCashPickupOrder);
  const getSettings = useServerFn(getShopSettingsPublic);
  const checkDiscount = useServerFn(validateDiscountCode);
  const [loading, setLoading] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryMethod>("delivery");
  // Solo aplica a recogida en tienda: pagar ahora con tarjeta o en efectivo allí.
  const [payMethod, setPayMethod] = useState<"card" | "cash">("card");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const customerName = `${firstName.trim()} ${lastName.trim()}`.trim();
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingPostalCode, setShippingPostalCode] = useState("");
  const [shippingCity, setShippingCity] = useState("");
  const [shippingProvince, setShippingProvince] = useState("");
  const [shippingCountry, setShippingCountry] = useState("España");
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [nacexPostalCode, setNacexPostalCode] = useState("");
  const [nacexAddress, setNacexAddress] = useState("");

  // Píxel de Meta: "Pago iniciado" una vez al entrar en la página de finalizar compra.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || items.length === 0) return;
    const fbq = (window as any).fbq;
    if (typeof fbq !== "function") return;
    checkoutTracked.current = true;
    const value = items.reduce((n, i) => n + parseFloat(i.price.amount) * i.quantity, 0);
    fbq("track", "InitiateCheckout", {
      content_ids: items.map((i) => i.variantId),
      content_type: "product",
      contents: items.map((i) => ({ id: i.variantId, quantity: i.quantity })),
      num_items: items.reduce((n, i) => n + i.quantity, 0),
      value: Math.round(value * 100) / 100,
      currency: items[0]?.price.currencyCode ?? "EUR",
    });
  }, [items]);

  // Datos del cliente que vienen del enlace "tu pedido se quedó a medias".
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("kasea_checkout_prefill");
      if (!raw) return;
      sessionStorage.removeItem("kasea_checkout_prefill");
      const c = JSON.parse(raw) as Record<string, string>;
      const parts = (c.name ?? "").trim().split(/\s+/);
      if (parts[0]) setFirstName(parts[0]);
      if (parts.length > 1) setLastName(parts.slice(1).join(" "));
      if (c.email) setCustomerEmail(c.email);
      if (c.phone) setCustomerPhone(c.phone);
      if (c.address) setShippingAddress(c.address);
      if (c.postalCode) setShippingPostalCode(c.postalCode);
      if (c.city) setShippingCity(c.city);
      if (c.province) setShippingProvince(c.province);
      if (c.country) setShippingCountry(c.country);
    } catch {
      /* sin datos guardados */
    }
  }, []);

  // Código de descuento
  const [codeInput, setCodeInput] = useState("");
  const [discount, setDiscount] = useState<{ code: string; percent: number } | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  // Tarifas de envío del admin
  const { data: settingsData } = useQuery({
    queryKey: ["shop-settings"],
    queryFn: () => getSettings(),
    staleTime: 60_000,
  });
  const settings: ShippingSettings = settingsData
    ? {
        flatCents: settingsData.shippingFlatCents,
        nacexCents: settingsData.shippingNacexCents,
        freeThresholdCents: settingsData.freeThresholdCents,
      }
    : DEFAULT_SHIPPING_SETTINGS;

  const applyCode = async () => {
    const code = codeInput.trim();
    if (!code) return;
    setCheckingCode(true);
    try {
      const res = await checkDiscount({ data: { code } });
      if ("error" in res) {
        setDiscount(null);
        toast.error(res.error);
        return;
      }
      setDiscount(res);
      setCodeInput("");
      toast.success(`Código ${res.code} aplicado: −${res.percent} %`);
    } catch {
      toast.error("No se pudo comprobar el código. Inténtalo de nuevo.");
    } finally {
      setCheckingCode(false);
    }
  };

  const onPay = async () => {
    // Datos básicos obligatorios para cualquier pedido
    if (!firstName.trim() || !lastName.trim() || !customerEmail.trim() || !customerPhone.trim()) {
      toast.error("Completa tus datos", {
        description: "Necesitamos nombre, apellidos, email y teléfono para que el envío llegue bien.",
      });
      return;
    }

    // Envío a domicilio
    if (delivery === "delivery") {
      const cp = shippingPostalCode.trim();

      if (
        !shippingAddress.trim() ||
        !cp ||
        !shippingCity.trim() ||
        !shippingProvince.trim() ||
        !shippingCountry.trim()
      ) {
        toast.error("Completa la dirección de envío", {
          description:
            "Necesitamos dirección, código postal, ciudad, provincia y país.",
        });
        return;
      }

      if (!/^\d{5}$/.test(cp)) {
        toast.error("Código postal no válido", {
          description: "Introduce un código postal español de 5 cifras.",
        });
        return;
      }
    }

    // Punto de recogida (desactivado de momento)
    if (
      delivery === "nacex_point" &&
      (!nacexPostalCode.trim() || !nacexAddress.trim())
    ) {
      toast.error("Completa los datos de recogida", {
        description:
          "Necesitamos el código postal y la dirección o zona donde quieres recoger.",
      });
      return;
    }

    setLoading(true);

    try {
      const res = await startCheckout({
        data: {
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            attributes: i.attributes,
            customDesignId: i.customDesignId,
          })),

          deliveryMethod: delivery,

          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),

          shippingAddress:
            delivery === "delivery" ? shippingAddress.trim() : undefined,
          shippingPostalCode:
            delivery === "delivery" ? shippingPostalCode.trim() : undefined,
          shippingCity:
            delivery === "delivery" ? shippingCity.trim() : undefined,
          shippingProvince:
            delivery === "delivery"
              ? provinceFromPostalCode(shippingPostalCode.trim()) ?? shippingProvince.trim()
              : undefined,
          shippingCountry:
            delivery === "delivery" ? shippingCountry.trim() : undefined,

          nacexPostalCode:
            delivery === "nacex_point" ? nacexPostalCode.trim() : undefined,
          nacexAddress:
            delivery === "nacex_point" ? nacexAddress.trim() : undefined,

          discountCode: discount?.code,

          origin: window.location.origin,
        },
      });

      if ("url" in res) {
        window.location.href = res.url;
        return;
      }

      toast.error(res.error ?? "No se pudo iniciar el pago.");
    } catch (error) {
      console.error(error);
      toast.error("No se pudo iniciar el pago", {
        description: "Inténtalo de nuevo.",
      });
    } finally {
      setLoading(false);
    }
  };
  // Recogida en tienda + pago en efectivo: registra el pedido sin pasar por Stripe.
  const onCashOrder = async () => {
    if (!firstName.trim() || !lastName.trim() || !customerPhone.trim()) {
      toast.error("Completa tus datos", {
        description: "Necesitamos tu nombre, apellidos y teléfono para preparar tu pedido.",
      });
      return;
    }

    setLoading(true);

    try {
      const res = await startCash({
        data: {
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
            attributes: i.attributes,
            customDesignId: i.customDesignId,
          })),
          customerName: customerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim() || undefined,
          discountCode: discount?.code,
        },
      });

      if ("ref" in res) {
        window.location.href = `/checkout/exito?session_id=${encodeURIComponent(res.ref)}`;
        return;
      }

      toast.error("No se pudo registrar el pedido", {
        description: res.error,
      });
    } catch (e) {
      toast.error("No se pudo registrar el pedido", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  };

  const isCash = delivery === "pickup" && payMethod === "cash";
  const currency = items[0]?.price.currencyCode ?? "EUR";

  // Importes en céntimos (mismas reglas que usa el servidor al cobrar).
  // Promoción: con una funda el envío es gratis y, desde la 2.ª, cada funda −25 %.
  const totals = cartTotals(items, discount?.percent ?? 0);
  const { subtotalCents, promoCents, caseCount } = totals;
  const discountCents = totals.codeDiscountCents;
  const discountedSubtotalCents = totals.totalCents;
  const shippingCents = computeShippingCents(
    delivery,
    { postalCode: shippingPostalCode, subtotalCents: discountedSubtotalCents, caseCount },
    settings,
  );
  const totalCents = discountedSubtotalCents + shippingCents;

  const subtotal = subtotalCents / 100;
  const shipping = shippingCents / 100;
  const total = totalCents / 100;

  const baleares = isBalearesPostalCode(shippingPostalCode);
  const freeShipping = qualifiesForFreeShipping(caseCount, discountedSubtotalCents, settings);
  const homePriceText = baleares
    ? freeShipping && FREE_SHIPPING_IN_BALEARES
      ? "Gratis"
      : `${formatPrice(BALEARES_SHIPPING_CENTS / 100, currency)} · Islas Baleares`
    : freeShipping
      ? "Gratis · tu pedido lleva una funda"
      : `${formatPrice(settings.flatCents / 100, currency)} · Gratis si tu pedido lleva una funda`;

  // Avisos: sin funda → "añade una funda y el envío es gratis";
  //         con 1 funda → "la 2.ª funda con −25 %".
  const showFreeShippingNudge = delivery === "delivery" && caseCount === 0 && shippingCents > 0 && !baleares;
  const showSecondCaseNudge = MULTI_CASE_PROMO_ON && caseCount === 1;

  if (items.length === 0) {
    return (
      <div className="container-luxe py-24 text-center">
        <ShoppingBag className="mx-auto h-12 w-12 text-muted-foreground" strokeWidth={1} />
        <h1 className="mt-6 font-display text-4xl">Tu bolsa está vacía</h1>
        <p className="mx-auto mt-3 max-w-md text-muted-foreground">
          Añade productos a la bolsa para poder finalizar tu compra.
        </p>
        <Link
          to="/tienda"
          className="mt-8 inline-flex h-12 items-center gap-2 rounded-md bg-espresso px-7 text-sm font-medium uppercase tracking-[0.14em] text-ivory transition-transform hover:-translate-y-0.5"
        >
          Ir a la tienda
        </Link>
      </div>
    );
  }

  return (
    <div className="container-luxe py-12 md:py-16">
      <Link
        to="/tienda"
        className="mb-8 inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-espresso"
      >
        <ArrowLeft className="h-4 w-4" /> Seguir comprando
      </Link>

      <h1 className="font-display text-4xl md:text-5xl">Finalizar compra</h1>
      {showChristmasNote() && (
        <p className="mt-3 text-sm text-muted-foreground">
          🎄 ¿Es un regalo? Haz tu pedido con tiempo y tenlo listo para Navidad.
        </p>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
        {/* Líneas del pedido */}
        <section>
          <h2 className="eyebrow mb-5">Tu pedido</h2>

          {showFreeShippingNudge && (
            <div className="mb-5 flex items-start gap-3 rounded-lg border border-espresso/20 bg-secondary/40 p-4">
              <Gift className="mt-0.5 h-5 w-5 flex-shrink-0 text-espresso" strokeWidth={1.5} />
              <div className="flex-1 text-sm">
                <p className="font-medium text-espresso">Añade una funda y el envío es gratis</p>
                <p className="mt-0.5 text-muted-foreground">
                  Con cualquier funda en tu pedido te ahorras {formatPrice(shipping, currency)} de envío.
                </p>
                <Link
                  to="/fundas-sublimacion"
                  className="mt-2 inline-block text-xs font-medium uppercase tracking-[0.14em] text-espresso underline underline-offset-4"
                >
                  Ver fundas
                </Link>
              </div>
            </div>
          )}
          {showSecondCaseNudge && (
            <div className="mb-5 flex items-start gap-3 rounded-lg border border-gold/50 bg-secondary/40 p-4">
              <Gift className="mt-0.5 h-5 w-5 flex-shrink-0 text-gold" strokeWidth={1.5} />
              <div className="flex-1 text-sm">
                <p className="font-medium text-espresso">
                  Tu segunda funda, con un {MULTI_CASE_DISCOUNT_PERCENT} % de descuento
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Añade otra funda y se aplicará el descuento automáticamente.
                </p>
                <Link
                  to="/fundas-sublimacion"
                  className="mt-2 inline-block text-xs font-medium uppercase tracking-[0.14em] text-espresso underline underline-offset-4"
                >
                  Elegir otra funda
                </Link>
              </div>
            </div>
          )}

          <ul className="divide-y divide-border/60 border-y border-border/60">
            {items.map((item) => {
              const img = item.product.node.images?.edges?.[0]?.node;
              return (
                <li key={item.lineId} className="flex gap-4 py-5">
                  <div className="h-24 w-20 flex-shrink-0 overflow-hidden rounded-sm bg-sand/40">
                    {img && (
                      <img
                        src={img.url}
                        alt={img.altText ?? item.product.node.title}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <h3 className="font-display text-lg leading-tight">{item.product.node.title}</h3>
                      {item.attributes && item.attributes.length > 0 && (
                        <p className="mt-1 text-xs text-espresso">
                          {item.attributes
                            .filter((a) => !a.value.startsWith("http"))
                            .map((a) => `${a.key}: ${a.value}`)
                            .join(" · ")}
                        </p>
                      )}
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatPrice(item.price.amount, item.price.currencyCode)}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center rounded-sm border border-border">
                        <button
                          onClick={() => updateQuantity(item.lineId, item.quantity - 1)}
                          className="px-3 py-1.5 hover:bg-secondary"
                          aria-label="Disminuir"
                        >
                          −
                        </button>
                        <span className="w-9 text-center text-sm">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.lineId, item.quantity + 1)}
                          className="px-3 py-1.5 hover:bg-secondary"
                          aria-label="Aumentar"
                        >
                          +
                        </button>
                      </div>
                      <button
                        onClick={() => removeItem(item.lineId)}
                        className="text-xs text-muted-foreground underline underline-offset-2 hover:text-espresso"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                  <div className="hidden w-24 text-right sm:block">
                    <span className="tabular-nums">
                      {formatPrice(parseFloat(item.price.amount) * item.quantity, currency)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Entrega + Resumen */}
        <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
          {/* Método de entrega */}
          <div className="rounded-xl border border-border/60 bg-card p-6">
            <h2 className="eyebrow mb-4">Entrega</h2>
            <div className="space-y-3">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                  delivery === "delivery" ? "border-espresso bg-secondary/40" : "border-border hover:bg-secondary/20"
                }`}
              >
                <input
                  type="radio"
                  name="delivery"
                  className="mt-1 accent-espresso"
                  checked={delivery === "delivery"}
                  onChange={() => setDelivery("delivery")}
                />
                <span className="flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    <Truck className="h-4 w-4" strokeWidth={1.5} /> {HOME_DELIVERY_LABEL}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{homePriceText}</span>
                </span>
              </label>

              {NACEX_POINT_ENABLED && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                    delivery === "nacex_point" ? "border-espresso bg-secondary/40" : "border-border hover:bg-secondary/20"
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery"
                    className="mt-1 accent-espresso"
                    checked={delivery === "nacex_point"}
                    onChange={() => setDelivery("nacex_point")}
                  />
                  <span className="flex-1">
                    <span className="flex items-center gap-2 font-medium">
                      <Truck className="h-4 w-4" strokeWidth={1.5} /> Recogida en punto
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {formatPrice(settings.nacexCents / 100, currency)} · Recogida en punto
                    </span>
                  </span>
                </label>
              )}

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                  delivery === "pickup" ? "border-espresso bg-secondary/40" : "border-border hover:bg-secondary/20"
                }`}
              >
                <input
                  type="radio"
                  name="delivery"
                  className="mt-1 accent-espresso"
                  checked={delivery === "pickup"}
                  onChange={() => setDelivery("pickup")}
                />
                <span className="flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    <Store className="h-4 w-4" strokeWidth={1.5} /> Recoger en tienda
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Gratis · Sin gastos de envío
                  </span>
                </span>
              </label>
            </div>

            {/* Datos del cliente */}
            <div className="mt-5 border-t border-border/60 pt-5">
              <p className="mb-4 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                Tus datos
              </p>

              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="co-first" className="mb-1 block text-xs font-medium">
                      Nombre *
                    </label>
                    <Input
                      id="co-first"
                      name="given-name"
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Tu nombre"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-last" className="mb-1 block text-xs font-medium">
                      Apellidos *
                    </label>
                    <Input
                      id="co-last"
                      name="family-name"
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Tus apellidos"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Email *
                  </label>
                  <Input
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="tu@email.com"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Te enviaremos aquí la confirmación y, si tu pedido se queda a medias, un único aviso.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Teléfono *
                  </label>
                  <Input
                    type="tel"
                    name="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Tu teléfono"
                  />
                </div>
              </div>

              {delivery === "delivery" && (
                <div className="mt-5 border-t border-border/60 pt-5">
                  <p className="mb-4 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Dirección de envío
                  </p>

                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        Dirección *
                      </label>
                      <Input
                        name="address"
                        autoComplete="street-address"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Calle, número, piso..."
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Código postal *
                        </label>
                        <Input
                          name="postal-code"
                          autoComplete="postal-code"
                          value={shippingPostalCode}
                          onChange={(e) => {
                            const cp = e.target.value.replace(/\D/g, "").slice(0, 5);
                            setShippingPostalCode(cp);
                            const prov = provinceFromPostalCode(cp);
                            if (prov) setShippingProvince(prov);
                          }}
                          placeholder="46100"
                          inputMode="numeric"
                          maxLength={5}
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Ciudad *
                        </label>
                        <Input
                          name="city"
                          autoComplete="address-level2"
                          value={shippingCity}
                          onChange={(e) => setShippingCity(e.target.value)}
                          placeholder="Ciudad"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        Provincia *
                      </label>
                      <Input
                        name="province"
                        autoComplete="address-level1"
                        value={shippingProvince}
                        onChange={(e) => setShippingProvince(e.target.value)}
                        placeholder="Provincia"
                      />
                    </div>

                    <p className="text-[11px] text-muted-foreground">Envíos a toda España.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Punto de recogida (desactivado de momento) */}
            {NACEX_POINT_ENABLED && delivery === "nacex_point" && (
              <div className="mt-5 border-t border-border/60 pt-5">
                <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Datos para la recogida
                </p>

                <p className="mb-4 text-xs text-muted-foreground">
                  Indica el código postal y la zona donde quieres recoger tu pedido.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Código postal *
                    </label>
                    <Input
                      value={nacexPostalCode}
                      onChange={(e) => setNacexPostalCode(e.target.value)}
                      placeholder="Ej.: 46100"
                      inputMode="numeric"
                      maxLength={10}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Dirección o zona donde quieres recoger *
                    </label>
                    <Input
                      value={nacexAddress}
                      onChange={(e) => setNacexAddress(e.target.value)}
                      placeholder="Ej.: Burjassot, zona centro"
                      maxLength={200}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Recogida en tienda: elegir pagar ahora con tarjeta o en efectivo allí. */}
            {delivery === "pickup" && (
              <div className="mt-5 border-t border-border/60 pt-5">
                <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  ¿Cómo quieres pagar?
                </p>
                <div className="space-y-3">
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                      payMethod === "card" ? "border-espresso bg-secondary/40" : "border-border hover:bg-secondary/20"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pay"
                      className="mt-1 accent-espresso"
                      checked={payMethod === "card"}
                      onChange={() => setPayMethod("card")}
                    />
                    <span className="flex-1">
                      <span className="flex items-center gap-2 font-medium">
                        <CreditCard className="h-4 w-4" strokeWidth={1.5} /> Pagar ahora con tarjeta
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">Pago seguro con Stripe.</span>
                    </span>
                  </label>

                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                      payMethod === "cash" ? "border-espresso bg-secondary/40" : "border-border hover:bg-secondary/20"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pay"
                      className="mt-1 accent-espresso"
                      checked={payMethod === "cash"}
                      onChange={() => setPayMethod("cash")}
                    />
                    <span className="flex-1">
                      <span className="flex items-center gap-2 font-medium">
                        <Banknote className="h-4 w-4" strokeWidth={1.5} /> Pagar en efectivo al recoger
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Reservamos tu pedido y pagas en tienda.
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border/60 bg-card p-6">
            <h2 className="eyebrow mb-5">Resumen</h2>

            {/* Código de descuento */}
            <div className="mb-5 border-b border-border/60 pb-5">
              {discount ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-espresso/30 bg-secondary/40 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-sm">
                    <Tag className="h-4 w-4 text-espresso" strokeWidth={1.5} />
                    <span className="font-medium">{discount.code}</span>
                    <span className="text-muted-foreground">−{discount.percent} %</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiscount(null)}
                    className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-espresso"
                    aria-label="Quitar código"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : !showCodeBox ? (
                <button
                  type="button"
                  onClick={() => setShowCodeBox(true)}
                  className="text-xs text-muted-foreground underline underline-offset-4 hover:text-espresso"
                >
                  ¿Tienes un código?
                </button>
              ) : (
                <>
                  <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Código de descuento
                  </label>
                  <div className="flex gap-2">
                    <Input
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyCode();
                        }
                      }}
                      placeholder="Escribe tu código"
                      maxLength={40}
                      autoCapitalize="characters"
                      autoComplete="off"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={applyCode}
                      disabled={checkingCode || !codeInput.trim()}
                      className="shrink-0"
                    >
                      {checkingCode ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aplicar"}
                    </Button>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-baseline justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{formatPrice(subtotal, currency)}</span>
              </div>
              {discount && discountCents > 0 && (
                <div className="flex items-baseline justify-between text-espresso">
                  <span>Descuento ({discount.percent} %)</span>
                  <span className="tabular-nums">−{formatPrice(discountCents / 100, currency)}</span>
                </div>
              )}
              {promoCents > 0 && (
                <div className="flex items-baseline justify-between text-espresso">
                  <span>2.ª funda y siguientes (−{MULTI_CASE_DISCOUNT_PERCENT} %)</span>
                  <span className="tabular-nums">−{formatPrice(promoCents / 100, currency)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-muted-foreground">
                  {delivery === "pickup" ? "Recogida en tienda" : "Envío"}
                </span>
                <span className="tabular-nums">
                  {shipping === 0 ? "Gratis" : formatPrice(shipping, currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-border/60 pt-3">
                <span className="eyebrow">Total</span>
                <span className="font-display text-2xl tabular-nums">
                  {formatPrice(total, currency)}
                </span>
              </div>
              <p className="text-right text-xs text-muted-foreground">IVA incluido</p>
            </div>

            <Button
              onClick={isCash ? onCashOrder : onPay}
              disabled={loading}
              className="mt-6 h-13 w-full rounded-none bg-espresso py-6 text-ivory tracking-[0.14em] hover:bg-espresso/90"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : isCash ? (
                <Banknote className="mr-2 h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Lock className="mr-2 h-4 w-4" strokeWidth={1.5} />
              )}
              {isCash ? "Confirmar pedido (pagas en tienda)" : "Pagar"}
            </Button>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <Lock className="h-3 w-3" strokeWidth={1.5} />
              {isCash
                ? "Reservamos tu pedido; pagas en efectivo al recogerlo en tienda."
                : "Apple Pay, Google Pay o tarjeta · pago seguro con Stripe"}
            </p>
            {delivery === "delivery" && (
              <p className="mt-1 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                <Truck className="h-3 w-3" strokeWidth={1.5} />
                {shipping === 0 ? "Envío gratis · " : ""}Recíbelo en 24/48 h
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
