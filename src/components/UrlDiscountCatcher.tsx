// Si se entra con ?codigo=XXXX (p. ej. desde el correo de carrito con el 5 %),
// se guarda el código para que se ponga solo en la bolsa y en el pago.
// El servidor lo vuelve a comprobar siempre (caducidad, usos).
import { useEffect } from "react";

export function UrlDiscountCatcher() {
  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get("codigo");
      if (!code || !/^[A-Za-z0-9-]{4,40}$/.test(code)) return;
      const expiresAt = new Date(Date.now() + 48 * 3600_000).toISOString();
      window.localStorage.setItem("kasea_wheel_code", JSON.stringify({ code: code.toUpperCase(), expiresAt }));
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  return null;
}
