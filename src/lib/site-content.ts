// ============================================================================
// Contenido editable de la web (textos por temporada).
//
// Fuente de verdad: tabla `site_content` (clave/valor) en Supabase, editable
// desde /admin/contenido. Aquí viven los valores POR DEFECTO (fallback) y la
// lista de campos que se muestran en el panel. Para añadir un texto editable:
//   1) añade su clave aquí (DEFAULTS + FIELDS),
//   2) siémbrala en la migración de site_content,
//   3) úsala en el componente con useSiteContent().
// ============================================================================
export type SiteContent = Record<string, string>;

export const SITE_CONTENT_DEFAULTS: SiteContent = {
  announcement_text: "Envío gratis en todas las fundas",
  hero_title_line1: "TU MOVIL MERECE",
  hero_title_line2: "una funda única",
  hero_intro:
    "En KASEA diseñamos exclusivamente fundas para iPhone. Elige tu modelo y, si no encuentras tu estilo, te lo creamos.",
  hero_cta: "Lo más vendido",
  // Datos legales (Términos y Política de Privacidad). Vacío = se muestra un
  // aviso "por completar" en la página legal.
  legal_business_name: "",
  legal_nif: "",
  legal_address: "",
  legal_email: "",
  legal_shipping_company: "",
  legal_delivery_days: "",
  // Pestañas de la ficha de las fundas.
  why_us_text:
    "Fundas hechas por nosotros en Burjassot (Valencia) con sublimación 3D: el diseño se funde en la funda y no se borra ni se despega. Si tienes cualquier problema, te atendemos nosotros directamente.",
  shipping_returns_text:
    "Envío gratis en todas las fundas. Lo recibes en 24/48 h en península.\nTienes 14 días desde que lo recibes para devolverlo si no te convence. Las fundas personalizadas no tienen devolución, porque se hacen solo para ti.",
  product_video_title: "Cómo son nuestras fundas",
  product_video_url: "",
};

export interface SiteContentField {
  key: keyof typeof SITE_CONTENT_DEFAULTS & string;
  label: string;
  help?: string;
  multiline?: boolean;
  /** "video": se muestra un botón para subir el vídeo. */
  kind?: "video";
}

// Orden y textos de ayuda tal como se muestran en el panel.
export const SITE_CONTENT_FIELDS: SiteContentField[] = [
  {
    key: "announcement_text",
    label: "Barra de anuncio (cinta superior)",
    help: "Frase que se desliza arriba del todo. Ej.: “Rebajas de primavera -20%”.",
  },
  { key: "hero_title_line1", label: "Portada · título (línea 1)" },
  { key: "hero_title_line2", label: "Portada · título (línea 2, en cursiva)" },
  {
    key: "hero_intro",
    label: "Portada · texto de introducción",
    multiline: true,
  },
  { key: "hero_cta", label: "Portada · texto del botón principal" },
  {
    key: "legal_business_name",
    label: "Legal · Razón social o nombre y apellidos",
    help: "Aparece en Términos y en la Política de Privacidad.",
  },
  { key: "legal_nif", label: "Legal · NIF / DNI" },
  { key: "legal_address", label: "Legal · Dirección completa" },
  { key: "legal_email", label: "Legal · Email de contacto" },
  { key: "legal_shipping_company", label: "Legal · Empresa de envíos" },
  { key: "legal_delivery_days", label: "Legal · Plazo de entrega (días)", help: "Ej.: 3-5" },
  {
    key: "why_us_text",
    label: "Fundas · pestaña “Por qué elegirnos”",
    multiline: true,
    help: "Sale en la ficha de cada funda. Vacío = la pestaña no sale.",
  },
  {
    key: "shipping_returns_text",
    label: "Fundas · pestaña “Envío y devoluciones”",
    multiline: true,
  },
  {
    key: "product_video_title",
    label: "Fundas · título de la pestaña del vídeo",
  },
  {
    key: "product_video_url",
    label: "Fundas · vídeo (el mismo para todas las fundas)",
    kind: "video",
    help: "MP4, menos de 50 MB y mejor de menos de 1 minuto. Vacío = la pestaña del vídeo no sale.",
  },
];

// Combina las filas guardadas con los valores por defecto (nunca deja huecos).
export function withDefaults(rows: SiteContent | null | undefined): SiteContent {
  return { ...SITE_CONTENT_DEFAULTS, ...(rows ?? {}) };
}
