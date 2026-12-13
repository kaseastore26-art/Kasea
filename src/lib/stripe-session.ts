/* eslint-disable @typescript-eslint/no-explicit-any */
// Datos del cliente de una sesión de Stripe Checkout.
//
// Para envío a domicilio, Stripe pide en su propia pantalla el correo, el
// nombre, el teléfono y la dirección (con Apple Pay / PayPal se rellenan
// solos). Para recogida en tienda los datos vienen de nuestro formulario
// (metadata). Esta función junta las dos fuentes: primero la metadata y, si
// falta algo, lo que recogió Stripe.
import { isIslandPostalCode, provinceFromPostalCode } from "@/lib/provinces";

export type SessionCustomer = {
  email: string | null;
  name: string | null;
  phone: string | null;
  address: {
    line1: string;
    postal_code: string;
    city: string;
    state: string;
    country: string;
  } | null;
  /** Dirección en Baleares, Canarias, Ceuta o Melilla. */
  island: boolean;
};

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function sessionCustomer(session: any): SessionCustomer {
  const m = session?.metadata ?? {};
  const details = session?.customer_details ?? {};
  // Según la versión de la API de Stripe, la dirección de envío está en un sitio u otro.
  const ship =
    session?.collected_information?.shipping_details ??
    session?.shipping_details ??
    session?.shipping ??
    null;
  const sa = ship?.address ?? null;

  const email = clean(m.customer_email) || clean(details.email) || clean(session?.customer_email) || null;
  const name = clean(m.customer_name) || clean(ship?.name) || clean(details.name) || null;
  const phone = clean(m.customer_phone) || clean(details.phone) || null;

  let address: SessionCustomer["address"] = null;
  if (clean(m.shipping_address)) {
    address = {
      line1: clean(m.shipping_address),
      postal_code: clean(m.shipping_postal_code),
      city: clean(m.shipping_city),
      state: clean(m.shipping_province),
      country: clean(m.shipping_country) || "ES",
    };
  } else if (sa && (clean(sa.line1) || clean(sa.postal_code))) {
    const cp = clean(sa.postal_code).replace(/\s/g, "");
    address = {
      line1: [clean(sa.line1), clean(sa.line2)].filter(Boolean).join(", "),
      postal_code: cp,
      city: clean(sa.city),
      state: provinceFromPostalCode(cp) ?? clean(sa.state),
      country: clean(sa.country) || "ES",
    };
  }

  return { email, name, phone, address, island: isIslandPostalCode(address?.postal_code) };
}
