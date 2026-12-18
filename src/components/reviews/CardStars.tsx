// Estrellas pequeñas debajo de cada funda en la tienda.
// No sale nada si esa funda aún no tiene opiniones publicadas.
import { Stars } from "./Stars";
import { fmtRating, useReviewSummaries } from "./useReviews";

export function CardStars({ handle, className = "" }: { handle: string; className?: string }) {
  const { data } = useReviewSummaries();
  const s = data?.[handle];
  if (!s || s.count === 0) return null;
  return (
    <div className={`flex items-center gap-1.5 text-xs text-muted-foreground ${className}`}>
      <Stars value={s.avg} size={12} />
      <span className="tabular-nums">
        {fmtRating(s.avg)} ({s.count})
      </span>
    </div>
  );
}
