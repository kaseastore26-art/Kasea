// Código de la ruleta guardado en el navegador (localStorage "kasea_wheel_code").
// Se vuelve a comprobar en el servidor: solo se usa si existe, no ha caducado
// y no se ha usado ya. Al caducar desaparece solo de la bolsa.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { validateDiscountCode } from "@/lib/discount.functions";

export type WheelDiscount = { code: string; percent: number; expiresAt: string };

export function readWheelCode(): { code: string; expiresAt: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem("kasea_wheel_code") || "null");
    if (!saved?.code || !saved?.expiresAt) return null;
    if (new Date(saved.expiresAt).getTime() <= Date.now()) return null;
    return saved;
  } catch {
    return null;
  }
}

/** Descuento de la ruleta válido ahora mismo (o null). `active` = la bolsa está abierta. */
export function useWheelDiscount(active: boolean): WheelDiscount | null {
  const check = useServerFn(validateDiscountCode);
  const [discount, setDiscount] = useState<WheelDiscount | null>(null);

  useEffect(() => {
    if (!active) return;
    const saved = readWheelCode();
    if (!saved) {
      setDiscount(null);
      return;
    }
    let cancelled = false;
    check({ data: { code: saved.code } })
      .then((res) => {
        if (cancelled) return;
        setDiscount("error" in res ? null : { code: res.code, percent: res.percent, expiresAt: saved.expiresAt });
      })
      .catch(() => {
        if (!cancelled) setDiscount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [active, check]);

  // Quitarlo de la bolsa en cuanto caduca.
  useEffect(() => {
    if (!discount) return;
    const ms = new Date(discount.expiresAt).getTime() - Date.now();
    if (ms <= 0) {
      setDiscount(null);
      return;
    }
    const t = setTimeout(() => setDiscount(null), Math.min(ms, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [discount]);

  return discount;
}
