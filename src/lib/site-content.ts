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
  // Cinta superior: una frase por línea (se van deslizando sin parar).
  announcement_messages: [
    "Envío gratis a península en 24/48 h",
    "Diseñadas y hechas en España",
    "Protección 2 en 1: pantalla y cámaras",
    "Atención directa por WhatsApp",
  ].join("\n"),
  // Nieve cayendo en la portada: "si" / "no".
  snow_enabled: "si",
  hero_title_line1: "TU MOVIL MERECE",
  hero_title_line2: "una funda única",
  hero_intro:
    "En KASEA diseñamos exclusivamente fundas para iPhone. Elige tu modelo y, si no encuentras tu estilo, te lo creamos.",
  hero_cta: "Lo más vendido",
  // Frase de la 2.ª foto de la portada (la 1.ª usa hero_title_line1/2).
  hero2_title_line1: "DISEÑADA PARA ENAMORAR",
  hero2_title_line2: "creada para proteger",
  // Aviso en el centro al pulsar "Pagar" (p. ej. retrasos por Reyes): "si" / "no".
  pay_notice_enabled: "si",
  pay_notice_title: "Aviso sobre Reyes",
  pay_notice_text:
    "Por el alto volumen de envíos de estas fechas, no podemos garantizar que tu pedido llegue antes del Día de Reyes (6 de enero).\n\nLas empresas de transporte están saturadas y es algo que queda fuera de nuestro alcance. Nosotros preparamos y enviamos tu pedido lo antes posible.",
  // Portada · sección "Nuestra historia" (foto en public/brand/nuestra-historia.jpg).
  brand_title: "Así nació Kasea",
  brand_text: [
    "Nuestra trayectoria comenzó en el sector de la telefonía, con nuestro propio negocio de reparación de dispositivos móviles y venta de accesorios.",
    "Con **más de una década de experiencia** y después de vender fundas de otras marcas, decidimos dar un paso más y crear la nuestra. Queríamos ofrecer diseños diferentes, apostar por la calidad y tener la posibilidad de fabricar nuestras propias fundas.",
    "**Juliana** decidió ponerse al frente de este proyecto con mucha ilusión, ganas y dedicación. Así nació Kasea, una marca creada a partir de nuestra experiencia y nuestras ganas de emprender algo propio.",
    "Desde entonces, trabajamos en el desarrollo de nuevos diseños, la selección de materiales y la mejora constante de nuestros productos.",
    "**Diseñamos y fabricamos nuestras fundas en España**, preparando cada pedido de manera individual y ofreciendo a nuestros clientes la posibilidad de elegir entre nuestros diseños exclusivos o crear una funda completamente personalizada.",
    "Somos una pequeña empresa que sigue creciendo gracias al esfuerzo, la dedicación y la confianza de nuestros clientes.",
    "~ Gracias por elegir Kasea y apoyar nuestro trabajo.",
  ].join("\n"),
  brand_signature: "Juliana · Fundadora de Kasea",
  // Instagram: enlaces de los posts a mostrar (uno por línea). Vacío = los 6 últimos.
  instagram_posts: "",
  // Datos legales (Términos y Política de Privacidad). Vacío = se muestra un
  // aviso "por completar" en la página legal.
  legal_business_name: "",
  legal_nif: "",
  legal_address: "",
  legal_email: "",
  legal_shipping_company: "",
  legal_delivery_days: "",
  // Pestañas de la ficha de las fundas.
  // (Claves nuevas: las antiguas why_us_text / shipping_returns_text ya no se usan.)
  product_why_us: [
    "• Diseños propios: los creamos y los hacemos nosotros, en Valencia.",
    "• También la personalizamos con tu foto, tu mascota o tu diseño.",
    "• Funda de dos piezas que protege de golpes y caídas del día a día.",
    "• Cubre los bordes y la zona de las cámaras.",
    "• Colores vivos gracias a la impresión por sublimación.",
    "• Si tienes cualquier duda, te atendemos nosotros directamente.",
  ].join("\n"),
  product_faq: [
    "¿Protege de verdad el móvil?",
    "Sí. Es una funda de dos piezas que protege de golpes y caídas del día a día, y cubre los bordes y la zona de las cámaras.",
    "¿El dibujo se borra con el tiempo?",
    "El diseño se imprime por sublimación: la tinta queda dentro de la superficie de la funda, no es una pegatina ni un vinilo. Aun así, como cualquier funda que se usa a diario, con el tiempo puede notarse algo de desgaste.",
    "¿Puedo hacerla con la foto de mi mascota?",
    "¡Claro! En Fundas personalizadas subes la foto que quieras: tu mascota, tu pareja, tu familia o un recuerdo especial.",
    "¿Y si mi foto no tiene buena calidad?",
    "Si vemos que se va a ver borrosa o pixelada, te escribimos antes de hacerla para buscar otra foto o arreglarla.",
    "¿Es compatible con MagSafe?",
    "Tienes las dos opciones: elige Normal o MagSafe al añadir la funda al carrito.",
    "¿Cuánto tarda en llegar?",
    "El envío es gratis y la recibes en 24/48 h en península.",
  ].join("\n"),
  product_shipping: [
    "Envío gratis en todas las fundas. La recibes en 24/48 h en península.",
    "Devoluciones",
    "Para hacer una devolución, avísanos de que quieres devolverlo y envíanos el producto dentro de los 14 días siguientes a recibirlo.",
    "El producto debe estar en su estado original: sin usar, en perfectas condiciones y con su embalaje original (caja, envoltorio, etc.) en perfecto estado. Una vez recibido y revisado, te devolveremos el importe íntegro de la compra.",
    "Los gastos de envío de la devolución corren a tu cargo.",
    "Las fundas personalizadas no tienen devolución, porque se hacen solo para ti (salvo que lleguen con algún defecto).",
    "Pago seguro",
    "Paga con tarjeta, Apple Pay o PayPal. Nosotros nunca vemos ni guardamos los datos de tu tarjeta.",
  ].join("\n"),
  // Bloque "Sobre nuestras fundas" al final de la página de Fundas.
  collection_about_text: [
    "Tu móvil, tu estilo, tu historia",
    "En Kasea hacemos fundas para iPhone con diseños propios y también fundas personalizadas con tu foto. Cada una la preparamos nosotros, en Valencia, cuidando cada detalle.",
    "Diseños que no verás en otro sitio",
    "Todos nuestros estampados los creamos nosotros y los imprimimos por sublimación, para que los colores salgan vivos y con detalle.",
    "Protección para el día a día",
    "Son fundas de dos piezas que protegen de golpes y caídas, y cubren los bordes y la zona de las cámaras. No tienes que elegir entre una funda bonita y una que proteja.",
    "Hazla tuya",
    "¿Tienes una foto especial? Tu mascota, tu pareja, tu familia, un viaje o una frase que te gusta. La convertimos en una funda hecha solo para ti.",
    "• Diseños propios y originales.",
    "• Fundas personalizadas con tu foto.",
    "• Protección de bordes y cámaras.",
    "• Envío gratis y entrega en 24/48 h.",
  ].join("\n"),
  product_video_title: "Cómo son nuestras fundas",
  product_video_url: "",
};

export interface SiteContentField {
  key: keyof typeof SITE_CONTENT_DEFAULTS & string;
  label: string;
  help?: string;
  multiline?: boolean;
  /** "video": botón para subir el vídeo. "toggle": interruptor sí / no. */
  kind?: "video" | "toggle";
}

// Orden y textos de ayuda tal como se muestran en el panel.
export const SITE_CONTENT_FIELDS: SiteContentField[] = [
  {
    key: "snow_enabled",
    label: "Nieve en la portada ❄️",
    kind: "toggle",
    help: "Copos de nieve suaves cayendo en la página de inicio. Enciéndela en invierno y apágala después de Reyes.",
  },
  {
    key: "announcement_messages",
    label: "Barra de anuncio (cinta superior)",
    help: "Frases que se deslizan arriba del todo. Escribe UNA FRASE POR LÍNEA (3 o 4 quedan mejor).",
    multiline: true,
  },
  {
    key: "pay_notice_enabled",
    label: "Aviso al pagar (en el centro de la pantalla)",
    kind: "toggle",
    help: "Sale cuando el cliente pulsa “Pagar”, una vez por visita. Apágalo cuando ya no haga falta (por ejemplo, después de Reyes).",
  },
  { key: "pay_notice_title", label: "Aviso al pagar · título" },
  { key: "pay_notice_text", label: "Aviso al pagar · texto", multiline: true },
  { key: "hero_title_line1", label: "Portada · título (línea 1)" },
  { key: "hero_title_line2", label: "Portada · título (línea 2, en cursiva)" },
  { key: "hero2_title_line1", label: "Portada · 2.ª foto · título (línea 1)", help: "La portada cambia de foto cada pocos segundos; esta es la frase de la segunda foto." },
  { key: "hero2_title_line2", label: "Portada · 2.ª foto · título (línea 2, en cursiva)" },
  { key: "brand_title", label: "Portada · Nuestra historia · título" },
  {
    key: "brand_text",
    label: "Portada · Nuestra historia · texto",
    multiline: true,
    help: "Un párrafo por línea. Se ven los 3 primeros y un botón “Leer toda la historia”. **Negrita en burdeos**, y una línea que empiece por ~ sale en cursiva. Vacío = la sección no sale.",
  },
  { key: "brand_signature", label: "Portada · Nuestra historia · firma" },
  {
    key: "instagram_posts",
    label: "Publicaciones de Instagram (portada y fichas)",
    multiline: true,
    help: "Pega el enlace de cada post, UNO POR LÍNEA, en el orden que quieras (hasta 6). En Instagram: post → ⋯ → Copiar enlace. Vacío = salen las 6 últimas. Se actualiza en unos minutos.",
  },
  {
    key: "hero_intro",
    label: "Portada · texto de introducción",
    multiline: true,
  },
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
    key: "product_why_us",
    label: "Fundas · pestaña “Por qué elegirnos”",
    multiline: true,
    help: "Una línea por punto. Empieza la línea con • para que salga como lista. Vacío = la pestaña no sale.",
  },
  {
    key: "product_faq",
    label: "Fundas · pestaña “Preguntas frecuentes”",
    multiline: true,
    help: "Una línea con la pregunta (terminada en ?) y debajo la respuesta. Vacío = la pestaña no sale.",
  },
  {
    key: "product_shipping",
    label: "Fundas · pestaña “Envío, devoluciones y pago seguro”",
    multiline: true,
  },
  {
    key: "collection_about_text",
    label: "Página de Fundas · bloque “Sobre nuestras fundas” (abajo del todo)",
    multiline: true,
    help: "Las líneas cortas sin punto final salen como subtítulo. Empieza con • para una lista. Vacío = no sale.",
  },
  {
    key: "product_video_url",
    label: "Fundas · vídeo (el mismo para todas las fundas)",
    kind: "video",
    help: "Sale en la ficha de las fundas, en lugar de la foto de las dos capas. Mejor vertical, MP4, menos de 50 MB y de menos de 1 minuto. Vacío = sale la foto.",
  },
];

// Combina las filas guardadas con los valores por defecto (nunca deja huecos).
export function withDefaults(rows: SiteContent | null | undefined): SiteContent {
  return { ...SITE_CONTENT_DEFAULTS, ...(rows ?? {}) };
}
