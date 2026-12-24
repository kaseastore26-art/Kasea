// ============================================================================
// Admin → Aros: plantilla para imprimir los aros magnéticos (solo para nosotros).
// El molde tiene dos huecos redondos. Se pone una foto en uno o en los dos,
// se mueve / amplía y se descarga el archivo a 300 ppp para Photoshop.
// Un hueco sin foto sale en blanco (sin tinta).
// ============================================================================
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PRINT_SHEET, PX_PER_MM } from "@/lib/case-design";
import { setPngDpi } from "@/lib/design-render";

export const Route = createFileRoute("/_authenticated/admin/aros")({
  component: AdminAros,
});

/**
 * Medidas del molde en mm. APROXIMADAS sacadas de fotos: cambiar aquí cuando
 * tengamos las de la regla.
 *  - moldW / moldH: tamaño del molde, en VERTICAL (así se imprime)
 *  - ringD: diámetro de fuera del aro (aro blanco ~5,5 cm)
 *  - centers: distancia del borde de arriba del molde al centro de cada hueco
 *  - bleed: color de más alrededor del aro (por si no queda perfecto en el molde)
 */
const MOLD = { moldW: 73, moldH: 140, ringD: 55, centers: [40, 104] as const, bleed: 5 };
const PRINT_D = MOLD.ringD + MOLD.bleed * 2; // diámetro que se pinta (mm)

/** Ajuste fino de cada hueco (mm): mueve el círculo impreso. Se guarda en este navegador. */
type Nudge = { x: number; y: number };
const NUDGE_KEY = "kasea_aros_ajuste";
const ZERO: Nudge[] = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];
function readNudges(): Nudge[] {
  try {
    const v = JSON.parse(localStorage.getItem(NUDGE_KEY) || "null");
    if (Array.isArray(v) && v.length === 2) return v.map((n) => ({ x: Number(n?.x) || 0, y: Number(n?.y) || 0 }));
  } catch {
    /* sin guardar */
  }
  return ZERO;
}

type Slot = {
  url: string;
  name: string;
  w: number;
  h: number;
  scale: number; // 1 = la foto cubre justo el círculo
  dx: number; // desplazamiento del centro, en mm
  dy: number;
};

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer la imagen"));
    img.src = url;
  });
}

/** Tamaño dibujado de la foto (mm) para que cubra el círculo × zoom. */
function drawnSize(s: Slot) {
  const k = (PRINT_D * s.scale) / Math.min(s.w, s.h);
  return { w: s.w * k, h: s.h * k };
}

async function renderRingsPrint(slots: Array<Slot | null>, nudges: Nudge[]): Promise<Blob> {
  const k = PX_PER_MM;
  const W = PRINT_SHEET.widthPx;
  const H = PRINT_SHEET.heightPx;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Molde centrado en la hoja
  const ox = (W - MOLD.moldW * k) / 2;
  const oy = (H - MOLD.moldH * k) / 2;
  const cx0 = ox + (MOLD.moldW / 2) * k;

  for (let i = 0; i < 2; i++) {
    const s = slots[i];
    if (!s) continue;
    const img = await loadImage(s.url);
    const cx = cx0 + (nudges[i]?.x ?? 0) * k;
    const cy = oy + (MOLD.centers[i] + (nudges[i]?.y ?? 0)) * k;
    const d = drawnSize(s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, (PRINT_D / 2) * k, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, cx + (s.dx - d.w / 2) * k, cy + (s.dy - d.h / 2) * k, d.w * k, d.h * k);
    ctx.restore();
  }

  // Marcas finas en las esquinas del molde (fuera del molde, para colocarlo)
  ctx.strokeStyle = "#bbbbbb";
  ctx.lineWidth = 2;
  const L = 6 * k;
  const g = 2 * k;
  const x1 = ox;
  const y1 = oy;
  const x2 = ox + MOLD.moldW * k;
  const y2 = oy + MOLD.moldH * k;
  ctx.beginPath();
  for (const [x, y, sx, sy] of [
    [x1, y1, -1, -1],
    [x2, y1, 1, -1],
    [x1, y2, -1, 1],
    [x2, y2, 1, 1],
  ] as const) {
    ctx.moveTo(x + sx * g, y);
    ctx.lineTo(x + sx * (g + L), y);
    ctx.moveTo(x, y + sy * g);
    ctx.lineTo(x, y + sy * (g + L));
  }
  ctx.stroke();

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo generar el PNG"))), "image/png"),
  );
  const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), 300);
  return new Blob([bytes], { type: "image/png" });
}

function RingSlot({
  index,
  slot,
  onChange,
}: {
  index: number;
  slot: Slot | null;
  onChange: (s: Slot | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen (JPG o PNG)");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      onChange({ url, name: file.name, w: img.naturalWidth, h: img.naturalHeight, scale: 1, dx: 0, dy: 0 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer la imagen");
    }
  }

  const leftPct = ((MOLD.moldW / 2 - PRINT_D / 2) / MOLD.moldW) * 100;
  const topPct = ((MOLD.centers[index] - PRINT_D / 2) / MOLD.moldH) * 100;
  const sizePct = (PRINT_D / MOLD.moldW) * 100;
  const ringPct = (MOLD.ringD / PRINT_D) * 100;

  return (
    <div
      ref={boxRef}
      className="absolute aspect-square touch-none overflow-hidden rounded-full bg-white shadow-inner"
      style={{ left: `${leftPct}%`, top: `${topPct}%`, width: `${sizePct}%`, cursor: slot ? "grab" : "pointer" }}
      onClick={() => {
        if (!slot) fileRef.current?.click();
      }}
      onPointerDown={(e) => {
        if (!slot) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, dx: slot.dx, dy: slot.dy };
      }}
      onPointerMove={(e) => {
        if (!slot || !drag.current || !boxRef.current) return;
        const mmPerPx = PRINT_D / boxRef.current.clientWidth;
        onChange({
          ...slot,
          dx: drag.current.dx + (e.clientX - drag.current.x) * mmPerPx,
          dy: drag.current.dy + (e.clientY - drag.current.y) * mmPerPx,
        });
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {slot ? (
        (() => {
          const d = drawnSize(slot);
          return (
            <img
              src={slot.url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: `${(d.w / PRINT_D) * 100}%`,
                height: `${(d.h / PRINT_D) * 100}%`,
                left: `${50 + ((slot.dx - d.w / 2) / PRINT_D) * 100}%`,
                top: `${50 + ((slot.dy - d.h / 2) / PRINT_D) * 100}%`,
              }}
            />
          );
        })()
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
          <ImagePlus className="h-6 w-6" />
          Subir foto
        </div>
      )}
      {/* Línea del aro real (lo de fuera es el margen de color) */}
      <div
        className="pointer-events-none absolute rounded-full border border-dashed border-rose-500/80"
        style={{ width: `${ringPct}%`, height: `${ringPct}%`, left: `${(100 - ringPct) / 2}%`, top: `${(100 - ringPct) / 2}%` }}
      />
    </div>
  );
}

function AdminAros() {
  const [slots, setSlots] = useState<Array<Slot | null>>([null, null]);
  const [busy, setBusy] = useState(false);
  const [nudges, setNudges] = useState<Nudge[]>(ZERO);
  useEffect(() => setNudges(readNudges()), []);
  function nudge(i: number, dx: number, dy: number, reset = false) {
    setNudges((prev) => {
      const next = prev.map((n, j) => (j !== i ? n : reset ? { x: 0, y: 0 } : { x: n.x + dx, y: n.y + dy }));
      try {
        localStorage.setItem(NUDGE_KEY, JSON.stringify(next));
      } catch {
        /* sin guardar */
      }
      return next;
    });
  }

  // Liberar las fotos al salir
  const urls = useRef(new Set<string>());
  useEffect(() => {
    slots.forEach((s) => s && urls.current.add(s.url));
  }, [slots]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const set = (i: number, s: Slot | null) => setSlots((prev) => prev.map((p, j) => (j === i ? s : p)));
  const hasAny = slots.some(Boolean);

  async function download() {
    setBusy(true);
    try {
      const blob = await renderRingsPrint(slots, nudges);
      const date = new Date().toISOString().slice(0, 10);
      const n = slots.filter(Boolean).length;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kasea_aros_${n}x_${date}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success("Aros listos para Photoshop");
    } catch (e) {
      toast.error("No se pudo generar el archivo", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-3xl">Aros magnéticos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Solo para vosotros: los clientes no ven esta página. Pon una foto en uno o en los dos huecos, muévela con el
          dedo o el ratón y descarga el archivo para Photoshop. El hueco sin foto sale en blanco (sin tinta).
        </p>
      </div>

      {/* Molde */}
      <div className="mx-auto grid max-w-3xl items-start gap-8 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[300px]">
        <div
          className="relative w-full rounded-2xl bg-gradient-to-br from-neutral-200 to-neutral-300 shadow"
          style={{ aspectRatio: `${MOLD.moldW} / ${MOLD.moldH}` }}
        >
          {[0, 1].map((i) => (
            <RingSlot key={i} index={i} slot={slots[i]} onChange={(s) => set(i, s)} />
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          La línea roja discontinua es el borde del aro. Lo de fuera es un poco de color de más por si no queda perfecto.
        </p>
        </div>

        <div>

        {/* Controles de cada hueco */}
        <div className="grid gap-4">
          {[0, 1].map((i) => {
            const s = slots[i];
            const other = i === 0 ? 1 : 0;
            return (
              <div key={i} className="rounded-xl border border-border p-4">
                <p className="mb-3 text-sm font-medium">{i === 0 ? "Aro de arriba" : "Aro de abajo"}</p>
                {s ? (
                  <>
                    <p className="mb-2 truncate text-xs text-muted-foreground">{s.name}</p>
                    <label className="text-xs text-muted-foreground">Tamaño</label>
                    <input
                      type="range"
                      min={1}
                      max={4}
                      step={0.01}
                      value={s.scale}
                      onChange={(e) => set(i, { ...s, scale: Number(e.target.value) })}
                      className="w-full"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => set(i, { ...s, scale: 1, dx: 0, dy: 0 })}>
                        Centrar
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => set(other, { ...s })}>
                        <Copy className="h-4 w-4" /> Copiar al otro
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => set(i, null)}>
                        <Trash2 className="h-4 w-4" /> Quitar
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Toca el círculo para subir una foto. Si lo dejas vacío, sale en blanco.</p>
                )}
                <div className="mt-4 border-t border-border pt-3">
                  <p className="text-xs font-medium">Ajuste fino de la impresión</p>
                  <p className="mb-2 text-[11px] text-muted-foreground">
                    Si en la prueba el color se va hacia un lado, mueve el círculo 1 mm cada vez. Se guarda para la próxima.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ["↑", 0, -1, "Subir 1 mm"],
                        ["↓", 0, 1, "Bajar 1 mm"],
                        ["←", -1, 0, "1 mm a la izquierda"],
                        ["→", 1, 0, "1 mm a la derecha"],
                      ] as const
                    ).map(([t, dx, dy, label]) => (
                      <Button key={t} size="sm" variant="outline" className="w-9 px-0" aria-label={label} title={label} onClick={() => nudge(i, dx, dy)}>
                        {t}
                      </Button>
                    ))}
                    <span className="ml-1 text-xs text-muted-foreground">
                      {nudges[i].y === 0 && nudges[i].x === 0
                        ? "Sin ajuste"
                        : [
                            nudges[i].y ? `${Math.abs(nudges[i].y)} mm ${nudges[i].y < 0 ? "arriba" : "abajo"}` : "",
                            nudges[i].x ? `${Math.abs(nudges[i].x)} mm ${nudges[i].x < 0 ? "izquierda" : "derecha"}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                    {(nudges[i].x !== 0 || nudges[i].y !== 0) && (
                      <Button size="sm" variant="ghost" onClick={() => nudge(i, 0, 0, true)}>
                        Quitar ajuste
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6">
          <Button size="lg" className="w-full gap-2" disabled={!hasAny || busy} onClick={download}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Descargar para imprimir
          </Button>
        </div>
        </div>
      </div>
    </div>
  );
}
