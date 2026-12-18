// Bloque "Sobre nuestras fundas" al final de la página de Fundas.
// El texto se cambia en Admin → Textos. Se muestra recortado con "Leer más"
// (el texto completo está siempre en la página, así Google lo lee entero).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";
import { RichText } from "@/components/RichText";

export function CollectionAbout() {
  const c = useSiteContent();
  const [open, setOpen] = useState(false);
  const text = (c.collection_about_text ?? "").trim();
  if (!text) return null;

  return (
    <section className="border-t border-border/60 bg-background">
      <div className="container-luxe max-w-3xl py-14 md:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Sobre nuestras fundas</p>
        <div className="relative mt-4">
          <div
            className={`overflow-hidden text-sm leading-relaxed text-muted-foreground transition-[max-height] duration-500 md:text-base ${
              open ? "max-h-[3000px]" : "max-h-56"
            }`}
          >
            <RichText text={text} headings headingClass="font-display text-xl text-foreground md:text-2xl" />
          </div>
          {!open && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-background to-transparent" />
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-4 inline-flex items-center gap-1.5 border-b border-foreground pb-0.5 text-sm font-medium"
        >
          {open ? "Leer menos" : "Leer más"}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
    </section>
  );
}
