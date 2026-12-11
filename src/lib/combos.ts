// ============================================================================
// "Combínalo": anillo MagSafe y funda de AirPods a juego con una funda.
//
// - Hay dos productos base (uno para el anillo y otro para la funda de AirPods)
//   que llevan el PRECIO y el STOCK de los accesorios en blanco. No salen en la
//   tienda ni en el catálogo de Meta: solo se compran desde "Combínalo".
// - Cada funda puede tener una foto de su anillo y/o de su funda de AirPods
//   (columnas products.ring_image_url / airpods_image_url, se suben en Admin).
//   Si una funda no tiene foto, no sale nada.
// ============================================================================
export const RING_HANDLE = "anillo-magsafe";
export const AIRPODS_HANDLE = "funda-airpods";
export const COMBO_HANDLES = [RING_HANDLE, AIRPODS_HANDLE];
/** Para filtros de Supabase: .not("handle", "in", COMBO_HANDLES_FILTER) */
export const COMBO_HANDLES_FILTER = `(${COMBO_HANDLES.join(",")})`;

export const AIRPODS_MODELS = ["AirPods Pro 3", "AirPods Pro 2", "AirPods 5", "AirPods 4"];

export const DESIGN_ATTR_KEY = "Diseño";
