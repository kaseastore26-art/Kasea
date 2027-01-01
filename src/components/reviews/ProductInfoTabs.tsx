// Pestañas desplegables de la ficha de las fundas:
// Descripción (abierta, con "Por qué elegirnos" dentro) · Envío, devoluciones y pago seguro.
// Las Preguntas frecuentes van aparte (ProductFaq), debajo de los productos recomendados.
// El vídeo ahora sale en el apartado de la funda (CaseLayers). Los textos se cambian en Admin → Textos. Una pestaña vacía no sale.
import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";
import { RichText, parseFaq } from "@/components/RichText";
import { GIFT_MIN_CASES, MULTI_CASE_DISCOUNT_PERCENT, MULTI_CASE_PROMO_ON } from "@/lib/pricing";

function Tab({
  title,
  children,
  onOpen,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  onOpen?: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={defaultOpen || undefined}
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

export function ProductInfoTabs({ description, title }: { description?: string | null; title?: string }) {
  const c = useSiteContent();
  const desc = (description ?? "").trim();
  const why = (c.product_why_us ?? "").trim();
  const ship = (c.product_shipping ?? "").trim();

  if (!desc && !why && !ship) return null;

  return (
    <section className="mx-auto mt-14 max-w-3xl space-y-3 md:mt-20">
      {(desc || why) && (
        <Tab title="Descripción" defaultOpen>
          <div className="space-y-8">
            {desc && <RichText text={title && !/^#\s/.test(desc) ? `# ${title}\n${desc}` : desc} tone="brand" />}
            {why && <RichText text={why} tone="brand" />}
            <BrandExtras />
          </div>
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

// Bloques fijos al final de la descripción (iguales en todas las fundas).
// Las ofertas salen de pricing.ts: si cambian allí, cambian aquí solas.
function BrandExtras() {
  const perks = [
    { big: "GRATIS", text: "Envío 24/48 h en península" },
    ...(MULTI_CASE_PROMO_ON ? [{ big: `−${MULTI_CASE_DISCOUNT_PERCENT} %`, text: "En tu segunda funda" }] : []),
    ...(GIFT_MIN_CASES > 0 ? [{ big: "REGALO", text: `Protector de cristal al comprar ${GIFT_MIN_CASES} fundas` }] : []),
  ];
  const trust = [
    { t: "Devoluciones en 14 días", d: "Para fundas no personalizadas." },
    { t: "Pago seguro", d: "Tus datos y transacciones protegidos." },
    { t: "Garantía de calidad", d: "Estamos aquí para ayudarte si tu producto presenta algún defecto." },
  ];
  return (
    <>
      <div className="rounded-xl bg-[#6b1424] px-5 py-6 text-white md:px-8 md:py-7">
        <p className="mb-3 text-center font-display text-2xl md:text-3xl">Más fundas, más ventajas</p>
        <div className="divide-y divide-white/20">
          {perks.map((k) => (
            <div key={k.big} className="flex items-baseline gap-4 py-3">
              <span className="w-[5.5rem] flex-shrink-0 text-lg font-bold text-[#f0d08a] md:text-xl">{k.big}</span>
              <span className="text-[15px]">{k.text}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-4 font-display text-2xl leading-tight text-[#6b1424] md:text-3xl">Compra con total tranquilidad.</h3>
        <ul className="space-y-4 rounded-xl border border-[#EBE3D6] bg-white px-5 py-5 md:px-6">
          {trust.map((x) => (
            <li key={x.t} className="flex gap-3">
              <span className="text-[#6b1424]" aria-hidden>✓</span>
              <div>
                <p className="font-semibold text-[#6b1424]">{x.t}</p>
                <p className="text-[15px] text-foreground/75">{x.d}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-2 text-center">
        <p className="font-display text-3xl tracking-[0.2em] text-[#6b1424]">KASEA</p>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">Tu estilo. Tu esencia. Tu funda.</p>
      </div>
    </>
  );
}

// Preguntas frecuentes de la ficha: van solas, al final (debajo de "También te puede gustar").
export function ProductFaq() {
  const c = useSiteContent();
  const faq = (c.product_faq ?? "").trim();
  if (!faq || parseFaq(faq).length === 0) return null;
  return (
    <section className="mx-auto mt-20 max-w-3xl md:mt-28">
      <h2 className="mb-6 text-center font-display text-3xl">Preguntas frecuentes</h2>
      <div className="rounded-xl border border-[#EBE3D6] bg-background px-5 py-4 text-sm leading-relaxed text-muted-foreground md:px-6 md:py-5">
        <FaqList text={faq} />
      </div>
    </section>
  );
}
