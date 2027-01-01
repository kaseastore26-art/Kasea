/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================================
// Feed de Instagram (6 últimas publicaciones) para la portada y las fichas.
//
// - La clave (token) la genera el dueño en developers.facebook.com y la pone en
//   Render como INSTAGRAM_ACCESS_TOKEN. NUNCA se muestra en la web.
// - Apps nuevas de Meta ("inicio de sesión unificado"): la clave no caduca y se
//   usa con graph.facebook.com + el número de la cuenta de Instagram, que va en
//   Render como INSTAGRAM_ACCOUNT_ID. Si esa variable está, se usa este modo.
// - El token caduca a los 60 días: el reloj (api/cron-emails) lo renueva solo
//   cada 7 días y guarda el nuevo en la tabla `instagram_feed` (solo servidor).
// - Las publicaciones se guardan en esa misma tabla y se piden a Instagram como
//   mucho una vez por hora. Si algo falla, el bloque simplemente no sale.
// - En Admin → Contenido ("instagram_posts") se pueden elegir los posts pegando
//   sus enlaces. Se buscan entre las ~100 últimas publicaciones; si falta alguno,
//   se rellena con los más recientes hasta llegar a 6.
// ============================================================================

export type InstagramPost = {
  id: string;
  image: string;
  permalink: string;
  caption: string;
  isVideo: boolean;
};

export type InstagramFeed = { username: string; posts: InstagramPost[] };

const GRAPH = "https://graph.instagram.com";
const FB_GRAPH = "https://graph.facebook.com/v27.0";

/** Modo "unificado": devuelve la base para /media y /perfil; si no, el modo clásico (/me). */
function endpoints() {
  const igId = (process.env.INSTAGRAM_ACCOUNT_ID || "").trim();
  if (igId) return { profile: `${FB_GRAPH}/${igId}`, media: `${FB_GRAPH}/${igId}/media`, unified: true };
  return { profile: `${GRAPH}/me`, media: `${GRAPH}/me/media`, unified: false };
}
const FEED_MAX_AGE_MS = 60 * 60 * 1000; // 1 hora
const REFRESH_EVERY_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function readRow(): Promise<any | null> {
  try {
    const db = await admin();
    const { data, error } = await db.from("instagram_feed").select("*").eq("id", "default").maybeSingle();
    if (error) return null;
    return data ?? null;
  } catch {
    return null;
  }
}

async function currentToken(row: any | null): Promise<string | null> {
  return (row?.token as string | undefined) || process.env.INSTAGRAM_ACCESS_TOKEN || null;
}

/** Código corto de un enlace de Instagram: .../p/ABC123/ o .../reel/ABC123/ → "ABC123". */
export function instagramCode(url: string): string | null {
  const m = url.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

/** Enlaces elegidos en Admin → Contenido (códigos cortos, en orden, máx. 6). */
async function readPicks(): Promise<string[]> {
  try {
    const db = await admin();
    const { data } = await db.from("site_content").select("value").eq("key", "instagram_posts").maybeSingle();
    const codes = String(data?.value ?? "")
      .split(/\s+/)
      .map((l) => instagramCode(l.trim()))
      .filter((c): c is string => !!c);
    return [...new Set(codes)].slice(0, 6);
  } catch {
    return [];
  }
}

function toPost(m: any): InstagramPost | null {
  const isVideo = m.media_type === "VIDEO";
  const image = isVideo ? m.thumbnail_url : m.media_url;
  if (!image || !m.permalink) return null;
  return {
    id: String(m.id),
    image: String(image),
    permalink: String(m.permalink),
    caption: String(m.caption ?? "").slice(0, 140),
    isVideo,
  };
}

async function fetchFromInstagram(token: string, picks: string[]): Promise<InstagramFeed> {
  const fields = "id,caption,media_type,media_url,thumbnail_url,permalink";
  const ep = endpoints();
  const meRes = await fetch(`${ep.profile}?fields=username&access_token=${encodeURIComponent(token)}`);
  const me = meRes.ok ? ((await meRes.json()) as any) : {};

  // Sin elegidos: basta con la primera página. Con elegidos: hasta ~100 posts.
  const all: any[] = [];
  let url: string | null = `${ep.media}?fields=${fields}&limit=${picks.length ? 50 : 12}&access_token=${encodeURIComponent(token)}`;
  for (let page = 0; url && page < (picks.length ? 2 : 1); page++) {
    const res: Response = await fetch(url);
    if (!res.ok) {
      if (page === 0) throw new Error(`Instagram ${res.status}`);
      break;
    }
    const json = (await res.json()) as any;
    all.push(...(json?.data ?? []));
    url = json?.paging?.next ?? null;
    if (picks.length && picks.every((c) => all.some((m) => instagramCode(String(m.permalink ?? "")) === c))) break;
  }

  const posts: InstagramPost[] = [];
  for (const code of picks) {
    const m = all.find((x) => instagramCode(String(x.permalink ?? "")) === code);
    const p = m && toPost(m);
    if (p) posts.push(p);
  }
  for (const m of all) {
    if (posts.length >= 6) break;
    if (posts.some((p) => p.id === String(m.id))) continue;
    const p = toPost(m);
    if (p) posts.push(p);
  }
  return { username: String(me?.username ?? ""), posts: posts.slice(0, 6) };
}

/** Lo usa la web: devuelve el feed guardado y lo actualiza si tiene más de 1 hora. */
export async function getInstagramFeed(): Promise<InstagramFeed | null> {
  const [row, picks] = await Promise.all([readRow(), readPicks()]);
  const picksKey = picks.join(",");
  const fresh =
    row?.feed &&
    row?.feed_updated_at &&
    (row.feed as any).picks === picksKey && // si cambias los elegidos, se vuelve a pedir
    Date.now() - new Date(row.feed_updated_at).getTime() < FEED_MAX_AGE_MS;
  if (fresh) return row.feed as InstagramFeed;

  const token = await currentToken(row);
  if (!token) return null;
  try {
    const feed = await fetchFromInstagram(token, picks);
    try {
      const db = await admin();
      await db
        .from("instagram_feed")
        .upsert(
          { id: "default", feed: { ...feed, picks: picksKey }, feed_updated_at: new Date().toISOString() },
          { onConflict: "id" },
        );
    } catch {
      /* sin tabla: se muestra igual, solo que sin guardar */
    }
    return feed;
  } catch (e) {
    console.error("[instagram] no se pudo leer el feed", e);
    // Mejor el último feed guardado (aunque sea viejo) que nada.
    return (row?.feed as InstagramFeed | undefined) ?? null;
  }
}

/** Lo llama el reloj: renueva el token cada 7 días para que no caduque nunca. */
export async function refreshInstagramTokenIfDue(): Promise<string> {
  if (endpoints().unified) return "no caduca"; // la clave del modo unificado es para siempre
  const row = await readRow();
  const token = await currentToken(row);
  if (!token) return "sin token";
  const last = row?.token_refreshed_at ? new Date(row.token_refreshed_at).getTime() : 0;
  if (Date.now() - last < REFRESH_EVERY_MS) return "no toca";
  try {
    const res = await fetch(
      `${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`,
    );
    if (!res.ok) return `error ${res.status}`;
    const json = (await res.json()) as any;
    if (!json?.access_token) return "sin respuesta";
    const db = await admin();
    await db
      .from("instagram_feed")
      .upsert(
        { id: "default", token: json.access_token, token_refreshed_at: new Date().toISOString() },
        { onConflict: "id" },
      );
    return "renovado";
  } catch (e) {
    console.error("[instagram] no se pudo renovar el token", e);
    return "error";
  }
}
