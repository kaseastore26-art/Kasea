// Botón flotante de WhatsApp (abajo a la derecha) para resolver dudas.
// En la ficha de una funda, el mensaje ya lleva el nombre de la funda.
// No sale en el Admin ni en el pago, para no molestar.
import { useRouterState } from "@tanstack/react-router";

export const WHATSAPP_NUMBER = "34711278306";

function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="currentColor">
      <path d="M16.04 3C9.03 3 3.33 8.7 3.33 15.71c0 2.24.59 4.43 1.7 6.36L3 29l7.12-1.99a12.7 12.7 0 0 0 5.92 1.47h.01c7.01 0 12.71-5.7 12.71-12.71S23.05 3 16.04 3Zm0 23.27h-.01a10.55 10.55 0 0 1-5.38-1.47l-.39-.23-4.23 1.18 1.13-4.12-.25-.42a10.52 10.52 0 0 1-1.62-5.6c0-5.83 4.75-10.57 10.58-10.57 2.83 0 5.48 1.1 7.48 3.1a10.5 10.5 0 0 1 3.1 7.48c0 5.83-4.75 10.65-10.41 10.65Zm5.8-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.71.16-.21.32-.82 1.03-1 1.24-.18.21-.37.24-.69.08-.32-.16-1.34-.49-2.55-1.57-.94-.84-1.58-1.88-1.76-2.2-.18-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.18.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.71-1.71-.97-2.34-.26-.62-.52-.53-.71-.54l-.61-.01c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.65s1.14 3.07 1.3 3.28c.16.21 2.24 3.42 5.43 4.8.76.33 1.35.52 1.81.67.76.24 1.45.21 2 .13.61-.09 1.88-.77 2.14-1.51.27-.74.27-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}

export function WhatsAppButton() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname.startsWith("/admin") || pathname.startsWith("/checkout") || pathname.startsWith("/auth")) return null;

  const product = pathname.startsWith("/product/")
    ? decodeURIComponent(pathname.split("/")[2] ?? "").replace(/-/g, " ")
    : null;
  const text = product
    ? `Hola Kasea, tengo una duda sobre la funda "${product}".`
    : pathname.startsWith("/personalizar") || pathname.startsWith("/fundas-personalizadas")
      ? "Hola Kasea, tengo una duda sobre las fundas personalizadas."
      : "Hola Kasea, tengo una duda.";

  return (
    <a
      href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noreferrer"
      aria-label="Escríbenos por WhatsApp"
      className="fixed bottom-4 right-4 z-40 [[data-sticky-buy]_&]:bottom-24 md:[[data-sticky-buy]_&]:bottom-6 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 md:bottom-6 md:right-6"
    >
      <WhatsAppIcon className="h-7 w-7" />
    </a>
  );
}
