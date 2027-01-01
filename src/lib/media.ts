// ¿Es un vídeo? (por la extensión del enlace). Los vídeos de la galería se
// guardan junto a las fotos del producto; así los distinguimos.
export function isVideoUrl(url: string | null | undefined): boolean {
  return !!url && /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url);
}
