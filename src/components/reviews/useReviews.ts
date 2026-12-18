import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getReviewSummariesPublic, getReviewsPublic } from "@/lib/reviews.functions";

/** Opiniones publicadas (todas) + resumen de la tienda y de esta funda. */
export function useReviews(handle?: string) {
  const fn = useServerFn(getReviewsPublic);
  return useQuery({
    queryKey: ["reviews-public", handle ?? ""],
    queryFn: () => fn({ data: { handle } }),
    staleTime: 5 * 60_000,
  });
}

/** Nota y nº de opiniones de cada funda (para las tarjetas de la tienda). */
export function useReviewSummaries() {
  const fn = useServerFn(getReviewSummariesPublic);
  return useQuery({
    queryKey: ["review-summaries"],
    queryFn: () => fn(),
    staleTime: 10 * 60_000,
  });
}

export function fmtRating(n: number): string {
  return n.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
