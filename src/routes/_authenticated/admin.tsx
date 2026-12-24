import { createFileRoute, Outlet, Link, useNavigate, redirect } from "@tanstack/react-router";
import { LogOut, Image, Package, LayoutDashboard, LayoutGrid, Receipt, Settings, UserCog, Type, Percent, Printer, ShoppingCart, BarChart3, Star, Mail, Send, CircleDot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkIsAdmin } from "@/lib/admin.functions";
import { toast } from "sonner";
import { useEffect } from "react";
import { excludeThisBrowserFromStats } from "@/lib/site-tracking";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  loader: async () => {
    const { isAdmin } = await checkIsAdmin();
    if (!isAdmin) {
      throw redirect({
        to: "/",
        search: {} as never,
      });
    }
    return { isAdmin };
  },
  errorComponent: ({ error }) => (
    <div className="container-luxe py-24 text-center">
      <h1 className="font-display text-3xl">Acceso denegado</h1>
      <p className="mt-4 text-sm text-muted-foreground">{error.message}</p>
      <Link to="/" className="mt-6 inline-block underline">Volver al inicio</Link>
    </div>
  ),
  notFoundComponent: () => <div className="container-luxe py-24 text-center">No encontrado</div>,
  component: AdminLayout,
});

function AdminLayout() {
  const navigate = useNavigate();
  // Este navegador es vuestro: no cuenta en las estadísticas.
  useEffect(() => {
    excludeThisBrowserFromStats();
  }, []);
  async function handleSignOut() {
    await supabase.auth.signOut();
    toast.success("Sesión cerrada");
    navigate({ to: "/" });
  }

  return (
    <div className="container-luxe py-8">
      <header className="mb-8 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Panel privado</p>
          <h1 className="font-display text-3xl">Administración</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin"
            activeOptions={{ exact: true }}
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <LayoutDashboard className="h-4 w-4" /> Inicio
          </Link>
          <Link
            to="/admin/carrusel"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Image className="h-4 w-4" /> Carrusel
          </Link>
          <Link
            to="/admin/categorias"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <LayoutGrid className="h-4 w-4" /> Categorías
          </Link>
          <Link
            to="/admin/productos"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Package className="h-4 w-4" /> Productos
          </Link>
          <Link
          to="/admin/stock-fundas"
          className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
  📱 Stock de fundas
</Link>
          <Link
            to="/admin/estadisticas"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <BarChart3 className="h-4 w-4" /> Estadísticas
          </Link>
          <Link
            to="/admin/opiniones"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Star className="h-4 w-4" /> Opiniones
          </Link>
          <Link
            to="/admin/suscriptores"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Mail className="h-4 w-4" /> Suscriptores
          </Link>
          <Link
            to="/admin/correos"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Send className="h-4 w-4" /> Correos
          </Link>
          <Link
            to="/admin/pedidos"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Receipt className="h-4 w-4" /> Pedidos
          </Link>
          <Link
            to="/admin/a-medias"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <ShoppingCart className="h-4 w-4" /> A medias
          </Link>
          <Link
            to="/admin/imprimir"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Printer className="h-4 w-4" /> Imprimir
          </Link>
          <Link
            to="/admin/aros"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <CircleDot className="h-4 w-4" /> Aros
          </Link>
          <Link
            to="/admin/ajustes"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Settings className="h-4 w-4" /> Ajustes
          </Link>
          <Link
            to="/admin/descuentos"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Percent className="h-4 w-4" /> Descuentos
          </Link>
          <Link
            to="/admin/contenido"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Type className="h-4 w-4" /> Textos
          </Link>
          <Link
            to="/admin/cuenta"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <UserCog className="h-4 w-4" /> Mi cuenta
          </Link>
          <Button variant="outline" size="sm" onClick={handleSignOut} className="gap-2">
            <LogOut className="h-4 w-4" /> Salir
          </Button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
