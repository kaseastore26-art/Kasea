// Ofertas después de pagar, en la página "Gracias por tu compra".
// Pantalla 1: una funda −15 % (5 min). Pantalla 2: 4 fundas −20 % (3 min).
// El servidor decide productos, precios y caducidad; aquí solo se pintan.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Loader2, X } from "lucide-react";
import {
  acceptUpsell,
  closeUpsellOffer,
  getUpsellOffer,
  type UpsellOffer,
} from "@/lib/upsell.functions";
import { applyPercentDiscount, formatEuros } from "@/lib/pricing";

type Offer = Extract<UpsellOffer, { ok: true }>;

function useCountdown(expiresAt: string | null, serverNow: string | null, onEnd: () => void) {
  // Diferencia entre el reloj del servidor y el del móvil, para que la cuenta
  // atrás sea la real aunque la hora del móvil esté mal.
  const skew = useMemo(
    () => (serverNow ? new Date(serverNow).getTime() - Date.now() : 0),
    [serverNow],
  );
  const calc = useCallback(
    () => (expiresAt ? new Date(expiresAt).getTime() - (Date.now() + skew) : 0),
    [expiresAt, skew],
  );
  const [left, setLeft] = useState(calc);
  const ended = useRef(false);
  useEffect(() => {
    ended.current = false;
    setLeft(calc());
    const t = setInterval(() => {
      const l = calc();
      setLeft(l);
      if (l <= 0 && !ended.current) {
        ended.current = true;
        onEnd();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc]);
  const s = Math.max(0, Math.floor(left / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function ModelPicker({
  offer,
  model,
  magsafe,
  setModel,
  setMagsafe,
}: {
  offer: Offer;
  model: string;
  magsafe: boolean;
  setModel: (m: string) => void;
  setMagsafe: (m: boolean) => void;
}) {
  const [open, setOpen] = useState(!offer.model);
  const list = magsafe ? offer.models.magsafe : offer.models.normal;
  return (
    <div className="mt-4 text-sm">
      {!open ? (
        <p className="text-muted-foreground">
          Para tu <strong className="font-medium text-foreground">{model || "iPhone"}</strong>
          {magsafe ? " · MagSafe" : ""}.{" "}
          <button type="button" onClick={() => setOpen(true)} className="underline underline-offset-2 hover:text-foreground">
            ¿Es para otra persona? Cambiar modelo
          </button>
        </p>
      ) : (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-11 w-full border border-border bg-background px-3 text-[16px] sm:text-sm"
            aria-label="Modelo de iPhone"
          >
            <option value="">Elige el modelo</option>
            {list.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={magsafe ? "m" : "n"}
            onChange={(e) => setMagsafe(e.target.value === "m")}
            className="h-11 border border-border bg-background px-3 text-[16px] sm:text-sm"
            aria-label="Tipo de funda"
          >
            <option value="n">Normal</option>
            <option value="m">MagSafe</option>
          </select>
        </div>
      )}
    </div>
  );
}

function Price({ base, percent }: { base: number; percent: number }) {
  return (
    <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
      <span className="text-sm text-muted-foreground line-through">{formatEuros(base)}</span>
      <span className="text-lg font-medium">{formatEuros(applyPercentDiscount(base, percent))}</span>
      <span className="text-xs font-medium text-emerald-700">Ahorras {percent} %</span>
    </p>
  );
}

export function PostPurchaseOffers({ sessionId, startAtStep2 }: { sessionId: string; startAtStep2?: boolean }) {
  const getOffer = useServerFn(getUpsellOffer);
  const accept = useServerFn(acceptUpsell);
  const closeOffer = useServerFn(closeUpsellOffer);
  const qc = useQueryClient();

  const [offer, setOffer] = useState<Offer | null>(null);
  const [visible, setVisible] = useState(false);
  const [model, setModel] = useState("");
  const [magsafe, setMagsafe] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [justAdded, setJustAdded] = useState(false);
  const loading = useRef(false);

  const load = useCallback(
    async (step: 1 | 2) => {
      if (loading.current) return;
      loading.current = true;
      try {
        let res = await getOffer({ data: { sessionId, step } });
        if (!res.ok && step === 1 && (res.reason === "done" || res.reason === "expired")) {
          res = await getOffer({ data: { sessionId, step: 2 } });
        }
        if (res.ok) {
          setOffer((cur) => (cur && cur.offerId === res.offerId ? cur : res));
          setError("");
          const list = res.magsafe ? res.models.magsafe : res.models.normal;
          setMagsafe(res.magsafe);
          setModel(res.model && list.includes(res.model) ? res.model : "");
          setVisible(true);
        } else if (!startAtStep2) {
          setVisible(false);
          setOffer(null);
        }
      } catch {
        setVisible(false);
      } finally {
        loading.current = false;
      }
    },
    [getOffer, sessionId, startAtStep2],
  );

  useEffect(() => {
    // Pequeña pausa para que primero vea "¡Gracias por tu compra!".
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (startAtStep2) {
      // Vuelve del pago rápido de la 1.ª oferta: Stripe tarda unos segundos en confirmarla.
      [800, 3000, 6000, 10000].forEach((ms) => timers.push(setTimeout(() => load(2), ms)));
    } else {
      timers.push(setTimeout(() => load(1), 1800));
    }
    return () => timers.forEach(clearTimeout);
  }, [load, startAtStep2]);

  const finish = useCallback(
    async (goNext: boolean) => {
      if (!offer) return;
      const step = offer.step;
      try {
        await closeOffer({ data: { sessionId, offerId: offer.offerId } });
      } catch {
        /* nada */
      }
      if (step === 1 && goNext) {
        setOffer(null);
        await load(2);
      } else {
        setVisible(false);
      }
    },
    [offer, closeOffer, sessionId, load],
  );

  const timeLeft = useCountdown(offer?.expiresAt ?? null, offer?.serverNow ?? null, () => finish(false));

  async function add(productId: string) {
    if (!offer) return;
    if (!model) return setError("Elige el modelo de iPhone.");
    setError("");
    setBusyId(productId);
    try {
      const res = await accept({
        data: { sessionId, offerId: offer.offerId, productId, model, magsafe, origin: window.location.origin },
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if ("redirect" in res) {
        window.location.href = res.redirect;
        return;
      }
      qc.invalidateQueries({ queryKey: ["order", sessionId] });
      if (offer.step === 1) {
        setJustAdded(true);
        setTimeout(async () => {
          setJustAdded(false);
          setOffer(null);
          await load(2);
        }, 1800);
      } else {
        setOffer({ ...offer, products: offer.products.map((p) => (p.id === productId ? { ...p, added: true } : p)) });
      }
    } catch {
      setError("No se pudo añadir. Inténtalo de nuevo.");
    } finally {
      setBusyId(null);
    }
  }

  if (!visible) return null;
  const extra = (p: { priceCents: number }) => p.priceCents + (magsafe && offer ? offer.magsafeExtraCents : 0);
  const payNote = offer?.isCash
    ? "Lo pagas al recoger tu pedido en la tienda."
    : "Se cobra con la misma forma de pago, sin volver a escribir la tarjeta.";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kasea-upsell-title"
    >
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto bg-[#fbf7f1] shadow-2xl sm:max-w-2xl">
        <button
          type="button"
          onClick={() => finish(false)}
          aria-label="Cerrar"
          className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-foreground/50 hover:text-foreground"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        {justAdded ? (
          <div className="px-6 py-16 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" strokeWidth={1.25} />
            <p className="mt-4 font-display text-3xl">¡Añadida a tu pedido!</p>
            <p className="mt-2 text-sm text-muted-foreground">Va en el mismo paquete, sin gastos de envío.</p>
          </div>
        ) : !offer ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-gold" />
          </div>
        ) : (
          <div className="px-5 pb-6 pt-6 sm:px-8 sm:pb-8">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Check className="h-3.5 w-3.5 text-emerald-700" /> {offer.isCash ? "Pedido registrado" : "Pedido pagado"}
            </p>

            {offer.step === 1 ? (
              <>
                <h2 id="kasea-upsell-title" className="mt-3 pr-6 font-display text-[1.7rem] leading-tight sm:text-3xl">
                  {offer.firstName ? `${offer.firstName}, acabas` : "Acabas"} de desbloquear una oferta especial del{" "}
                  <span className="italic text-coffee">{offer.percent} %</span>
                </h2>
                <div className="mt-4 bg-[#efe4d6] px-4 py-2.5 text-center text-sm">
                  La oferta caduca en <strong className="tabular-nums">{timeLeft}</strong>
                </div>
                {offer.products.slice(0, 1).map((p) => (
                  <div key={p.id} className="mt-5 grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="mx-auto aspect-[4/5] w-3/5 overflow-hidden bg-secondary sm:w-full">
                      {p.image && <img src={p.image} alt={p.title} className="h-full w-full object-cover" />}
                    </div>
                    <div>
                      <h3 className="font-display text-2xl leading-tight">{p.title}</h3>
                      <Price base={extra(p)} percent={offer.percent} />
                      <p className="mt-2 text-sm text-muted-foreground">
                        Solo ahora, en esta página. Si la cierras, la oferta desaparece.
                      </p>
                      <ModelPicker offer={offer} model={model} magsafe={magsafe} setModel={setModel} setMagsafe={setMagsafe} />
                      <div className="mt-4 flex justify-between border-t border-border/70 pt-3 text-sm">
                        <span>Envío</span>
                        <span>Gratis · va en el mismo paquete</span>
                      </div>
                      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
                      <button
                        type="button"
                        disabled={!!busyId}
                        onClick={() => add(p.id)}
                        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 bg-espresso px-5 text-xs font-medium uppercase tracking-[0.18em] text-ivory transition hover:bg-coffee disabled:opacity-70"
                      >
                        {busyId === p.id && <Loader2 className="h-4 w-4 animate-spin" />}
                        Añadir a mi pedido · {formatEuros(applyPercentDiscount(extra(p), offer.percent))}
                      </button>
                      <p className="mt-2 text-center text-xs text-muted-foreground">{payNote}</p>
                      <button
                        type="button"
                        onClick={() => finish(false)}
                        className="mt-3 w-full text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                      >
                        Rechazar esta oferta
                      </button>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                <h2 id="kasea-upsell-title" className="mt-3 pr-6 font-display text-[1.7rem] leading-tight sm:text-3xl">
                  ¡No te pierdas esto{offer.firstName ? `, ${offer.firstName}` : ""}!
                </h2>
                <div className="mt-4 bg-[#efe4d6] px-4 py-2.5 text-center text-sm">
                  Añade cualquiera de estas fundas con un <strong>{offer.percent} %</strong> de descuento.{" "}
                  Oferta por tiempo limitado: <strong className="tabular-nums">{timeLeft}</strong>
                </div>
                <ModelPicker offer={offer} model={model} magsafe={magsafe} setModel={setModel} setMagsafe={setMagsafe} />
                {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
                <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4">
                  {offer.products.map((p) => (
                    <div key={p.id} className="flex flex-col">
                      <div className="aspect-[4/5] overflow-hidden bg-secondary">
                        {p.image && <img src={p.image} alt={p.title} loading="lazy" className="h-full w-full object-cover" />}
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm leading-snug">{p.title}</p>
                      <Price base={extra(p)} percent={offer.percent} />
                      <button
                        type="button"
                        disabled={p.added || !!busyId}
                        onClick={() => add(p.id)}
                        className={`mt-auto inline-flex h-10 w-full items-center justify-center gap-1.5 px-2 text-[0.68rem] font-medium uppercase tracking-[0.12em] transition ${
                          p.added
                            ? "border border-emerald-700 text-emerald-800"
                            : "bg-espresso text-ivory hover:bg-coffee disabled:opacity-70"
                        }`}
                      >
                        {busyId === p.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : p.added ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Añadida
                          </>
                        ) : (
                          <>Añadir · {formatEuros(applyPercentDiscount(extra(p), offer.percent))}</>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-5 text-center text-xs text-muted-foreground">
                  Envío gratis: van en el mismo paquete. {payNote}
                </p>
                <button
                  type="button"
                  onClick={() => finish(false)}
                  className="mt-3 w-full text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  {offer.products.some((p) => p.added) ? "Terminar" : "No, gracias"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
