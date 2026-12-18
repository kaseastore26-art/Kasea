import { supabase } from "@/integrations/supabase/client";

const BUCKET = "site-images";

async function convertToWebp(file: File): Promise<Blob> {
  // Si ya es WebP, no lo convertimos otra vez.
  if (file.type === "image/webp") {
    return file;
  }

  // Solo convertimos PNG y JPEG.
  // Otros formatos se mantienen tal cual.
  if (file.type !== "image/png" && file.type !== "image/jpeg") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = new Image();

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("No se pudo leer la imagen."));
      image.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const ctx = canvas.getContext("2d");

    if (!ctx) {
      throw new Error("No se pudo preparar la imagen.");
    }

    ctx.drawImage(image, 0, 0);

    const webp = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("No se pudo convertir la imagen a WebP."));
            return;
          }

          resolve(blob);
        },
        "image/webp",
        0.85,
      );
    });

    return webp;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// Imágenes de tienda: productos, carrusel y categorías.
export async function uploadImage(
  file: File,
  folder: "carousel" | "products" | "categories",
): Promise<string> {
  const optimizedFile = await convertToWebp(file);

  const path = `${folder}/${crypto.randomUUID()}.webp`;

  const { error } = await supabase.storage.from(BUCKET).upload(
    path,
    optimizedFile,
    {
      cacheControl: "31536000",
      upsert: false,
      contentType: "image/webp",
    },
  );

  if (error) {
    throw new Error(error.message);
  }

  const { data } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(path);

  return data.publicUrl;
}

export async function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";

    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
    };

    input.click();
  });
}

/** Igual que pickFile, pero deja elegir varias fotos a la vez. */
export async function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.onchange = () => {
      resolve(Array.from(input.files ?? []));
    };
    input.click();
  });
}

// Vídeo de la ficha de producto (bucket "site-videos", máx. 50 MB).
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export async function uploadVideo(file: File): Promise<string> {
  if (!file.type.startsWith("video/")) throw new Error("Elige un archivo de vídeo.");
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`El vídeo pesa ${(file.size / 1024 / 1024).toFixed(0)} MB. El máximo es 50 MB.`);
  }
  const ext = file.type === "video/quicktime" ? "mov" : file.type === "video/webm" ? "webm" : "mp4";
  const path = `product/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("site-videos").upload(path, file, {
    cacheControl: "31536000",
    upsert: false,
    contentType: file.type,
  });
  if (error) throw new Error(error.message);
  return supabase.storage.from("site-videos").getPublicUrl(path).data.publicUrl;
}

export async function pickVideo(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/mp4,video/quicktime,video/webm,video/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
