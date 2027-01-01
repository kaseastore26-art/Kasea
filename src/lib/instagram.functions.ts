import { createServerFn } from "@tanstack/react-start";
import type { InstagramFeed } from "./instagram.server";

// Pública: las 6 últimas publicaciones de Instagram (o null si no está conectado).
export const getInstagramFeedPublic = createServerFn({ method: "GET" }).handler(
  async (): Promise<InstagramFeed | null> => {
    const { getInstagramFeed } = await import("./instagram.server");
    return getInstagramFeed();
  },
);
