// Solo presentación: estos importes NO se usan en el carrito ni al cobrar.
// Precios anteriores de las fundas de catálogo indicados por el comercio.
// La versión MagSafe mantiene el suplemento de 5 € de la versión Normal.
const previousNormalCentsByDesign: Readonly<Record<string, number>> = {
  // Antes 21,99 € (ahorro de 2 € con el precio actual de 19,99 €).
  "kasea rudolph": 2199,
  "kasea preppy": 2199,
  "kasea fawn": 2199,
  "kasea lila star": 2199,
  "kasea cocoa dots": 2199,
  "kasea frambuesa": 2199,
  // Antes 20,99 € (ahorro de 1 € con el precio actual de 19,99 €).
  "kasea sahara snake": 2099,
  "kasea safari": 2099,
  "kasea cherry lines": 2099,
  "kasea ginger love": 2099,
  "kasea ebano": 2099,
  "kasea black white": 2099,
  "kasea marea": 2099,
  "kasea choco cat": 2099,
  "kasea pug duo": 2099,
  "kasea mivo": 2099,
};

function normalizeDesign(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-_\s]+/g, " ").trim();
}

export function catalogPriceComparison(title: string, amount: string, magsafe = false) {
  const currentCents = Math.round(Number(amount) * 100);
  // Si el precio real cambia, no se inventa una nueva comparación.
  if (currentCents !== (magsafe ? 2499 : 1999)) return null;

  const design = normalizeDesign(title);
  const previousNormal = Object.hasOwn(previousNormalCentsByDesign, design)
    ? previousNormalCentsByDesign[design]
    : 2299;
  const previousCents = previousNormal + (magsafe ? 500 : 0);
  return { previousCents, savingsCents: previousCents - currentCents };
}
