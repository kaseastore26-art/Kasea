// "Síguenos en Instagram": las 6 últimas publicaciones. Al tocar una se abre
// ese post en Instagram. Si Instagram no está conectado (o falla), no sale nada.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play } from "lucide-react";

// Icono de Instagram dibujado aquí (la librería de iconos ya no trae logos de marcas).
function Instagram({ className = "" }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  );
}
import { getInstagramFeedPublic } from "@/lib/instagram.functions";

export function InstagramFeed({ className = "" }: { className?: string }) {
  const fn = useServerFn(getInstagramFeedPublic);
  const { data } = useQuery({
    queryKey: ["public", "instagram-feed"],
    queryFn: () => fn(),
    staleTime: 30 * 60 * 1000,
  });
  if (!data || data.posts.length < 3) return null;
  const profile = data.username ? `https://www.instagram.com/${data.username}/` : "https://www.instagram.com/";

  return (
    <section className={className}>
      <div className="mb-6 text-center md:mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Síguenos</p>
        <h2 className="mt-2 font-display text-4xl md:text-5xl">En Instagram</h2>
        {data.username && (
          <a
            href={profile}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#6b1424] hover:underline"
          >
            <Instagram className="h-4 w-4" strokeWidth={1.8} />@{data.username}
          </a>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5 md:grid-cols-6 md:gap-3">
        {data.posts.map((p) => (
          <a
            key={p.id}
            href={p.permalink}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative block aspect-square overflow-hidden rounded-md bg-muted md:rounded-xl"
            aria-label={p.caption ? `Ver en Instagram: ${p.caption}` : "Ver publicación en Instagram"}
          >
            <img
              src={p.image}
              alt={p.caption || "Publicación de Kasea en Instagram"}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            {p.isVideo && (
              <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/50">
                <Play className="h-3 w-3 fill-white text-white" />
              </span>
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/30">
              <Instagram className="h-7 w-7 text-white opacity-0 transition group-hover:opacity-100" strokeWidth={1.6} />
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
