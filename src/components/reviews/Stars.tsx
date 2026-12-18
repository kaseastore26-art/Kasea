// Estrellas de las opiniones: de solo lectura (con medias estrellas) y para elegir.
import { useState } from "react";

const STAR_PATH =
  "M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5z";

export const STAR_COLOR = "#E8A93A";

/** Estrellas fijas. `value` admite decimales (4,6 → cuatro y media aprox.). */
export function Stars({ value, size = 16, className = "" }: { value: number; size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[1px] ${className}`} aria-label={`${value} de 5 estrellas`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <svg viewBox="0 0 24 24" width={size} height={size} className="absolute inset-0" aria-hidden>
              <path d={STAR_PATH} fill="#E3DED6" />
            </svg>
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
                  <path d={STAR_PATH} fill={STAR_COLOR} />
                </svg>
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

const LABELS = ["", "Muy mala", "Mala", "Normal", "Buena", "¡Me encanta!"];

/** Estrellas para elegir (formularios). */
export function StarPicker({
  value,
  onChange,
  size = 34,
}: {
  value: number;
  onChange: (n: number) => void;
  size?: number;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Puntuación">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} estrellas`}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
            className="transition-transform active:scale-90"
          >
            <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
              <path d={STAR_PATH} fill={n <= shown ? STAR_COLOR : "#E3DED6"} />
            </svg>
          </button>
        ))}
      </div>
      <span className="h-4 text-xs text-muted-foreground">{LABELS[shown] ?? ""}</span>
    </div>
  );
}
