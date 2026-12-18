// Reduce la foto de una opinión en el navegador (máx. 1400 px, WebP) y la
// devuelve como data URL, lista para mandarla al servidor.
export async function photoToDataUrl(file: File, maxSide = 1400): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Elige una foto");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("No se pudo leer la foto (prueba con otra)"));
      img.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo preparar la foto");
    ctx.drawImage(img, 0, 0, w, h);
    let out = canvas.toDataURL("image/webp", 0.82);
    // Safari antiguo no sabe hacer WebP: usa JPEG.
    if (!out.startsWith("data:image/webp")) out = canvas.toDataURL("image/jpeg", 0.82);
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function pickPhoto(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
