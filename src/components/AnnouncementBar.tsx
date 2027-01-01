import { useSiteContent } from "@/hooks/useSiteContent";

// Cinta superior con varias frases que se deslizan sin parar.
// El grupo de frases se pinta dos veces seguidas y se mueve exactamente la
// mitad, así el final empalma con el principio sin saltos.
export function AnnouncementBar() {
  const content = useSiteContent();
  const raw = content.announcement_messages || content.announcement_text || "Envío gratis en todas las fundas";
  const messages = raw
    .split("\n")
    .map((m) => m.trim())
    .filter(Boolean);
  // Con pocas frases repetimos el grupo para que llene pantallas anchas.
  const group = messages.length >= 3 ? messages : [...messages, ...messages, ...messages];

  const renderGroup = (copy: number) => (
    <div className="flex shrink-0 items-center" aria-hidden={copy > 0 || undefined}>
      {group.map((m, i) => (
        <span key={i} className="flex items-center text-[11px] uppercase tracking-[0.2em]">
          <span className="px-6 md:px-10">{m}</span>
          <span className="text-[8px] text-[#c9a96a]">◆</span>
        </span>
      ))}
    </div>
  );

  return (
    <div className="kasea-marquee overflow-hidden bg-espresso text-ivory" role="region" aria-label="Avisos de la tienda">
      <div className="kasea-marquee-track flex w-max whitespace-nowrap py-2.5">
        {renderGroup(0)}
        {renderGroup(1)}
      </div>
    </div>
  );
}
