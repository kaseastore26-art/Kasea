import { createFileRoute } from "@tanstack/react-router";
import { AccessoryCategoryPage } from "@/components/AccessoryCategoryPage";
import { getAccessoriesProductsPublic } from "@/lib/catalog.functions";
import type { ShopifyProduct } from "@/lib/shopify";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/accesorios/airpods")({
  head: () =>
    seo({
      title: "Fundas para AirPods | Kasea Store",
      description: "Fundas para AirPods Pro 3, Pro 2, 4 y 5 con diseños Kasea, a juego con tu funda. Envío a toda España.",
      path: "/accesorios/airpods",
    }),
  // Los productos se cargan ya en el servidor: así Google los ve en el HTML.
  loader: async () => {
    try {
      return { products: (await getAccessoriesProductsPublic()) as ShopifyProduct[] };
    } catch {
      return { products: null };
    }
  },
  component: function AccesoriosAirpodsPage() {
    const { products } = Route.useLoaderData();
    return <AccessoryCategoryPage category="airpods" initialProducts={products} />;
  },
});
