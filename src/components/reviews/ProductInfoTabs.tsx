// Pestañas desplegables de la ficha de las fundas:
// Descripción · Por qué elegirnos · vídeo "Cómo son nuestras fundas" · Envío y devoluciones.
// Los textos y el vídeo se cambian en Admin → Textos. Una pestaña vacía no sale.
import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";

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

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="space-y-3">
      {text
        .split(/\n+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t, i) => (
          <p key={i}>{t}</p>
        ))}
    </div>
  );
}

export function ProductInfoTabs({ description }: { description?: string | null }) {
  const c = useSiteContent();
  const [loadVideo, setLoadVideo] = useState(false);
  const desc = (description ?? "").trim();
  const why = (c.why_us_text ?? "").trim();
  const ship = (c.shipping_returns_text ?? "").trim();
  const video = (c.product_video_url ?? "").trim();

  if (!desc && !why && !ship && !video) return null;

  return (
    <section className="mx-auto mt-14 max-w-3xl space-y-3 md:mt-20">
      {desc && (
        <Tab title="Descripción">
          <Paragraphs text={desc} />
        </Tab>
      )}
      {why && (
        <Tab title="Por qué elegirnos">
          <Paragraphs text={why} />
        </Tab>
      )}
      {video && (
        <Tab title={(c.product_video_title ?? "").trim() || "Cómo son nuestras fundas"} onOpen={() => setLoadVideo(true)}>
          {/* El vídeo solo se descarga cuando alguien abre la pestaña. */}
          <div className="overflow-hidden rounded-lg bg-[#111]">
            {loadVideo && (
              <video
                src={video}
                controls
                playsInline
                preload="metadata"
                className="mx-auto max-h-[75svh] w-full object-contain"
              />
            )}
          </div>
        </Tab>
      )}
      {ship && (
        <Tab title="Envío y devoluciones">
          <Paragraphs text={ship} />
        </Tab>
      )}
    </section>
  );
}
