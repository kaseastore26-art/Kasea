import { createFileRoute } from "@tanstack/react-router";
import { AccessoryCategoryPage } from "@/components/AccessoryCategoryPage";
import { getAccessoriesProductsPublic } from "@/lib/catalog.functions";
import type { ShopifyProduct } from "@/lib/shopify";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/accesorios/anillos")({
  head: () =>
    seo({
      title: "Anillos MagSafe para iPhone | Kasea Store",
      description: "Anillos magnéticos MagSafe con diseños Kasea, a juego con tu funda. Envío a toda España.",
      path: "/accesorios/anillos",
    }),
  // Los productos se cargan ya en el servidor: así Google los ve en el HTML.
  loader: async () => {
    try {
      return { products: (await getAccessoriesProductsPublic()) as ShopifyProduct[] };
    } catch {
      return { products: null };
    }
  },
  component: function AccesoriosAnillosPage() {
    const { products } = Route.useLoaderData();
    return <AccessoryCategoryPage category="anillos" initialProducts={products} />;
  },
});
