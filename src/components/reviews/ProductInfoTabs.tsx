// Pestañas desplegables de la ficha de las fundas:
// Descripción · Por qué elegirnos · Preguntas frecuentes · Envío, devoluciones y pago seguro.
// El vídeo ahora sale en el apartado de la funda (CaseLayers). Los textos se cambian en Admin → Textos. Una pestaña vacía no sale.
import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";
import { RichText, parseFaq } from "@/components/RichText";

function Tab({ title, children, onOpen }: { title: string; children: ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group rounded-xl border border-[#EBE3D6] bg-background"
      onToggle={(e) => {
        const isOpen = (e.currentTarget as HTMLDetailsElement).open;
        setOpen(isOpen);
        if (isOpen) onOpen?.();
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 md:px-6 md:py-5 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">{title}</span>
        {open ? (
          <Minus className="h-4 w-4 flex-shrink-0 text-gold" strokeWidth={1.75} />
        ) : (
          <Plus className="h-4 w-4 flex-shrink-0 text-gold" strokeWidth={1.75} />
        )}
      </summary>
      <div className="border-t border-[#EBE3D6] px-5 py-4 text-sm leading-relaxed text-muted-foreground md:px-6 md:py-5">
        {children}
      </div>
    </details>
  );
}

function FaqList({ text }: { text: string }) {
  const items = parseFaq(text);
  return (
    <div className="divide-y divide-[#EBE3D6]">
      {items.map((f, i) => (
        <details key={i} className="group py-3 first:pt-0 last:pb-0">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-3 font-medium text-foreground [&::-webkit-details-marker]:hidden">
            {f.q}
            <Plus className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold transition-transform group-open:rotate-45" strokeWidth={1.75} />
          </summary>
          <p className="mt-2 whitespace-pre-line">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function ProductInfoTabs({ description }: { description?: string | null }) {
  const c = useSiteContent();
  const desc = (description ?? "").trim();
  const why = (c.product_why_us ?? "").trim();
  const faq = (c.product_faq ?? "").trim();
  const ship = (c.product_shipping ?? "").trim();

  if (!desc && !why && !faq && !ship) return null;

  return (
    <section className="mx-auto mt-14 max-w-3xl space-y-3 md:mt-20">
      {desc && (
        <Tab title="Descripción">
          <RichText text={desc} />
        </Tab>
      )}
      {why && (
        <Tab title="Por qué elegirnos">
          <RichText text={why} />
        </Tab>
      )}
      {faq && parseFaq(faq).length > 0 && (
        <Tab title="Preguntas frecuentes">
          <FaqList text={faq} />
        </Tab>
      )}
      {ship && (
        <Tab title="Envío, devoluciones y pago seguro">
          <RichText text={ship} headings />
        </Tab>
      )}
    </section>
  );
}
