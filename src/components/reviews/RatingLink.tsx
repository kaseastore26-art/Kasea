// "★★★★★ 4,9 (25 opiniones)" junto al título de la ficha. Al tocarlo baja a
// las opiniones. Si esta funda aún no tiene, muestra las de la tienda; si no
// hay ninguna publicada, no sale nada.
import { Stars } from "./Stars";
import { fmtRating, useReviews } from "./useReviews";

export function RatingLink({ handle }: { handle: string }) {
  const { data } = useReviews(handle);
  if (!data) return null;
  const own = data.product.count > 0;
  const s = own ? data.product : data.summary;
  if (s.count === 0) return null;
  const word = s.count === 1 ? "opinión" : "opiniones";
  return (
    <a
      href="#opiniones"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById("opiniones")?.scrollIntoView({ behavior: "smooth" });
      }}
      className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
    >
      <Stars value={s.avg} size={14} />
      <span className="font-semibold text-foreground tabular-nums">{fmtRating(s.avg)}</span>
      <span className="underline-offset-2 hover:underline">
        ({s.count} {own ? word : `${word} de clientes`})
      </span>
    </a>
  );
}
