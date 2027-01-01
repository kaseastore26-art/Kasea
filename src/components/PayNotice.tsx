// Aviso en el centro de la pantalla al pulsar "Pagar" (p. ej. retrasos por Reyes).
// Se enciende/apaga y se cambia el texto en Admin → Textos. Sale una vez por visita,
// se quita solo a los pocos segundos (o al tocarlo) y la compra sigue sola al pago.
import { useEffect, useState } from "react";
import { useSiteContent } from "@/hooks/useSiteContent";

type Resolver = (ok: boolean) => void;
let openNotice: ((resolve: Resolver) => void) | null = null;
const SEEN_KEY = "kasea_pay_notice_seen";
const SHOW_MS = 6000; // tiempo para leerlo

/** Lo llama el botón de pagar. Devuelve true si se puede seguir. */
export async function confirmPayNotice(): Promise<boolean> {
  if (!openNotice) return true;
  try {
    if (sessionStorage.getItem(SEEN_KEY) === "1") return true;
  } catch {
    /* sin almacenamiento: se enseña igual */
  }
  return new Promise<boolean>((resolve) => openNotice?.(resolve));
}

export function PayNoticeHost() {
  const c = useSiteContent();
  const enabled = c.pay_notice_enabled === "si" && !!(c.pay_notice_text ?? "").trim();
  const [resolver, setResolver] = useState<Resolver | null>(null);
  const [visible, setVisible] = useState(false);

  // Se quita solo a los pocos segundos.
  useEffect(() => {
    if (!resolver) return;
    const t = setTimeout(() => close(), SHOW_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolver]);

  useEffect(() => {
    openNotice = enabled
      ? (resolve) => {
          setResolver(() => resolve);
          requestAnimationFrame(() => setVisible(true));
        }
      : null;
    return () => {
      openNotice = null;
    };
  }, [enabled]);

  const close = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* nada */
    }
    setVisible(false);
    const r = resolver;
    setTimeout(() => {
      setResolver(null);
      r?.(true);
    }, 200);
  };

  if (!resolver) return null;
  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-5 transition-opacity duration-200 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="pay-notice-title"
      onClick={close}
    >
      <div
        className={`w-full max-w-sm rounded-2xl bg-[#fbf7f1] p-6 text-center shadow-2xl transition-transform duration-200 ${
          visible ? "scale-100" : "scale-95"
        }`}
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#6b1424] text-2xl">
          <span aria-hidden>👑</span>
        </div>
        <h2 id="pay-notice-title" className="font-display text-2xl text-[#6b1424]">
          {c.pay_notice_title || "Aviso importante"}
        </h2>
        <span aria-hidden className="mx-auto mt-3 block h-0.5 w-10 bg-gold" />
        <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-foreground/80">{c.pay_notice_text}</p>
        {/* Barrita que se va vaciando mientras se ve el aviso */}
        <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-[#eadfce]">
          <div
            className="h-full bg-[#6b1424]"
            style={{ width: visible ? "0%" : "100%", transition: visible ? `width ${SHOW_MS}ms linear` : "none" }}
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Te llevamos al pago…</p>
      </div>
    </div>
  );
}
