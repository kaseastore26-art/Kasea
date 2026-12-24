// ============================================================================
// "Así es tu funda": foto de las dos capas (carcasa + interior de silicona)
// con números y explicación. Si el cliente elige MagSafe se ve la foto con el
// aro del imán; si no, la de la funda normal.
// Fotos en /public/img/capas-normal.jpg y /public/img/capas-magsafe.jpg
// Si hay vídeo subido en Admin → Textos ("Fundas · vídeo"), sale el vídeo en
// lugar de la foto: empieza solo, sin sonido y en bucle al llegar a esta parte.
// ============================================================================
import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";

function QualityVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  // Solo se reproduce cuando se ve en pantalla (y se pausa al salir).
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [src]);

  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[340px] overflow-hidden rounded-[2rem] bg-[#111] shadow-sm">
      <video
        ref={ref}
        src={src}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        aria-label="Vídeo de la calidad de las fundas Kasea"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <button
        type="button"
        onClick={() => {
          const v = ref.current;
          const next = !muted;
          setMuted(next);
          if (v) {
            v.muted = next;
            if (!next) v.play().catch(() => {});
          }
        }}
        aria-label={muted ? "Activar sonido" : "Quitar sonido"}
        className="absolute bottom-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/70"
      >
        {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
    </div>
  );
}

// Posición de los números sobre cada foto (en % de la caja 4:5).
const PHOTOS = {
  normal: {
    src: "/img/capas-normal.jpg",
    alt: "Funda Kasea normal: carcasa con diseño e interior de silicona negro",
    badges: [
      { n: "1", left: 64.7, top: 69.2 },
      { n: "2", left: 19.1, top: 59 },
    ],
  },
  magsafe: {
    src: "/img/capas-magsafe.jpg",
    alt: "Funda Kasea MagSafe: carcasa con diseño e interior de silicona negro con imán MagSafe",
    badges: [
      { n: "1", left: 73.9, top: 68.9 },
      { n: "2", left: 23, top: 78.6 },
    ],
  },
} as const;

export function CaseLayers({ magsafe }: { designUrl?: string; magsafe?: boolean }) {
  const photo = magsafe ? PHOTOS.magsafe : PHOTOS.normal;
  const video = (useSiteContent().product_video_url ?? "").trim();

  const items = [
    {
      n: "1",
      title: "Funda rígida",
      text: "Aquí va el diseño impreso.",
    },
    {
      n: "2",
      title: "Interior de silicona",
      text: magsafe
        ? "Amortigua los golpes del día a día y lleva el imán MagSafe integrado."
        : "Amortigua los golpes y las caídas del día a día.",
    },
    ...(magsafe
      ? [
          {
            n: "🧲",
            title: "Imán MagSafe",
            text: "Se engancha a cargadores, soportes y carteras MagSafe.",
          },
        ]
      : []),
    {
      n: "+",
      title: "Borde protector",
      text: "Sobresale un poco para que la cámara y la pantalla no rocen al dejar el móvil boca abajo.",
    },
  ];

  return (
    <section className="mt-20 md:mt-28">
      <p className="eyebrow mb-3 text-[#9b1c3a]">
        {magsafe ? "Funda MagSafe · con imán" : "Funda normal · sin imán"}
      </p>
      <h2 className="font-display text-3xl leading-tight md:text-5xl">
        {video ? (
          <>
            Mira la calidad <em className="italic">de cerca</em>
          </>
        ) : (
          <>
            Funda 2 en 1 <em className="italic">para mayor protección</em>
          </>
        )}
      </h2>

      <div className="mt-8 grid items-center gap-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-14">
        {video ? (
          <QualityVideo src={video} />
        ) : (
        <div className="overflow-hidden rounded-[2rem] bg-white">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-[520px]">
            <img
              key={photo.src}
              src={photo.src}
              alt={photo.alt}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-contain"
            />
            {photo.badges.map((b) => (
              <span
                key={b.n}
                className="absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white bg-black text-base font-bold text-white shadow-lg md:h-12 md:w-12 md:text-lg"
                style={{ left: `${b.left}%`, top: `${b.top}%` }}
              >
                {b.n}
              </span>
            ))}
          </div>
        </div>
        )}

        <div>
          <ol className="space-y-6">
            {items.map((it) => (
              <li key={it.title} className="flex gap-4">
                <span
                  className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-base font-bold ${
                    it.n === "+" ? "border-2 border-black text-black" : "bg-black text-white"
                  }`}
                >
                  {it.n}
                </span>
                <div>
                  <p className="text-lg font-medium leading-snug">{it.title}</p>
                  <p className="text-muted-foreground">{it.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-muted-foreground">
            {magsafe
              ? "¿No usas accesorios magnéticos? La funda normal es igual de resistente y más económica."
              : "¿Usas cargador o soporte magnético? Elige arriba la versión MagSafe."}
          </p>
        </div>
      </div>
    </section>
  );
}
