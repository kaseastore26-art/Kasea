import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Plus, Pencil, Trash2, Loader2, Upload, Package, ImageOff, ArrowUp, ArrowDown, Search, Maximize2, GripVertical } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPrice } from "@/lib/shopify";
import { uploadImage, pickFile, pickFiles, uploadVideo, pickVideo } from "@/lib/admin-upload";
import { isVideoUrl } from "@/lib/media";
import { whitenBackground, equalizeSize } from "@/lib/product-image";
import {
  listProductsAdmin,
  upsertProduct,
  deleteProduct,
  setProductOrder,
  updateProductImageUrl,
} from "@/lib/admin-catalog.functions";
async function downloadImage(url: string): Promise<Blob> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("No se pudo descargar la imagen.");
  }
  return await response.blob();
}

// Solo fondo blanco (no cambia el tamaño).
async function normalizeImageToWhite(url: string): Promise<File> {
  return await whitenBackground(await downloadImage(url));
}

const ACCESSORY_TAGS = ["accesorios", "colgantes", "protectores", "cargadores", "otros", "anillos", "airpods"];
const isCaseRow = (p: { isCustom: boolean; tags?: string[] | null }) =>
  !p.isCustom && !(p.tags ?? []).some((t) => ACCESSORY_TAGS.includes(String(t).trim().toLowerCase()));

// Pestañas para ver los productos por tipo (en vez de todos mezclados).
const KIND_TABS: Array<{ key: string; label: string }> = [
  { key: "all", label: "Todos" },
  { key: "fundas", label: "Fundas" },
  { key: "personalizadas", label: "Personalizadas" },
  { key: "anillos", label: "Anillos" },
  { key: "airpods", label: "AirPods" },
  { key: "protectores", label: "Protectores" },
  { key: "cargadores", label: "Cargadores" },
  { key: "colgantes", label: "Cuerdas" },
  { key: "accesorios", label: "Accesorios" },
  { key: "otros", label: "Otros" },
];
function productKind(p: { isCustom: boolean; tags?: string[] | null }): string {
  if (p.isCustom) return "personalizadas";
  const tag = (p.tags ?? []).map((t) => String(t).trim().toLowerCase()).find((t) => ACCESSORY_TAGS.includes(t));
  return tag ?? "fundas";
}
const KIND_STORAGE_KEY = "kasea_admin_products_tab";

/** Fila de la tabla que se puede arrastrar (por el asa ⋮⋮ de la izquierda). */
function SortableRow({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative" as const,
    zIndex: isDragging ? 10 : undefined,
  };
  const handle = (
    <button
      type="button"
      {...attributes}
      {...listeners}
      disabled={disabled}
      className="flex h-8 w-6 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-secondary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
      aria-label="Arrastrar para mover"
      title={disabled ? "Borra la búsqueda para poder arrastrar" : "Arrastra para mover"}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={`border-b last:border-0 hover:bg-secondary/20 ${isDragging ? "bg-white shadow-lg" : ""}`}
    >
      {children(handle)}
    </tr>
  );
}

export const Route = createFileRoute("/_authenticated/admin/productos")({
  component: AdminProductos,
});

type ProductRow = Awaited<ReturnType<typeof listProductsAdmin>>[number];

interface FormState {
  id?: string;
  title: string;
  description: string;
  priceEuros: string;
  stock: string;
  status: "active" | "draft" | "archived";
  imageUrl: string;
  extraImages: string[];
  isCustom: boolean;
  ringImageUrl: string;
  airpodsImageUrl: string;
  category: "accesorios" | "colgantes" | "protectores" | "cargadores" | "otros" | "anillos" | "airpods" | "";
}

const EMPTY: FormState = {
  title: "",
  description: "",
  priceEuros: "19.99",
  stock: "0",
  status: "active",
  imageUrl: "",
  extraImages: [],
  isCustom: false,
  ringImageUrl: "",
  airpodsImageUrl: "",
  category: "",
};

function AdminProductos() {
  const qc = useQueryClient();
  const listFn = useServerFn(listProductsAdmin);
  const saveFn = useServerFn(upsertProduct);
  const delFn = useServerFn(deleteProduct);
  const orderFn = useServerFn(setProductOrder);
  const [reordering, setReordering] = useState(false);
  const updateImageFn = useServerFn(updateProductImageUrl);
  const [normalizing, setNormalizing] = useState(false);

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["admin-products"],
    queryFn: () => listFn(),
  });

  const [search, setSearch] = useState("");
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = norm(search);
  // Pestaña elegida (se recuerda en este navegador).
  const [kind, setKindState] = useState<string>(() => {
    try {
      return (typeof window !== "undefined" && window.localStorage.getItem(KIND_STORAGE_KEY)) || "all";
    } catch {
      return "all";
    }
  });
  const setKind = (k: string) => {
    setKindState(k);
    try {
      window.localStorage.setItem(KIND_STORAGE_KEY, k);
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
  };
  const kindCounts = products.reduce<Record<string, number>>((acc, p) => {
    const k = productKind(p);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  // Si la pestaña guardada ya no tiene productos, se ven todos.
  const activeKind = kind !== "all" && !(kindCounts[kind] > 0) ? "all" : kind;
  const byKind = activeKind === "all" ? products : products.filter((p) => productKind(p) === activeKind);
  const shown = q ? byKind.filter((p) => norm(p.title).includes(q) || norm(p.handle).includes(q)) : byKind;

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  function openCreate() {
    setForm(EMPTY);
    setOpen(true);
  }
  function openEdit(p: ProductRow) {
    setForm({
      id: p.id,
      title: p.title,
      description: p.description,
      priceEuros: (p.priceCents / 100).toFixed(2),
      stock: String(p.stock),
      status: p.status as FormState["status"],
      imageUrl: p.imageUrl,
      extraImages: p.extraImages ?? [],
      isCustom: p.isCustom,
      ringImageUrl: p.ringImageUrl ?? "",
      airpodsImageUrl: p.airpodsImageUrl ?? "",
      category: (p.tags?.[0] ?? "") as FormState["category"],
    });
    setOpen(true);
  }

  async function handleUpload() {
    const file = await pickFile();
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, "products");
      setForm((f) => ({ ...f, imageUrl: url }));
    } catch (e) {
      toast.error("No se pudo subir la imagen", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleExtraUpload() {
    const files = await pickFiles();
    if (files.length === 0) return;
    setUploading(true);
    try {
      for (const file of files) {
        const url = await uploadImage(file, "products");
        setForm((f) => ({ ...f, extraImages: [...f.extraImages, url] }));
      }
    } catch (e) {
      toast.error("No se pudo subir la imagen", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  }

  // Vídeo para la galería: se guarda junto a las fotos y sale en la ficha en bucle y sin sonido.
  async function handleExtraVideoUpload() {
    const file = await pickVideo();
    if (!file) return;
    if (file.type === "video/quicktime" || /\.mov$/i.test(file.name)) {
      toast.warning("Este vídeo es .MOV", {
        description: "Puede que no se vea en Android ni en Chrome. Mejor súbelo en MP4 (pídeme que te lo convierta).",
      });
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.warning(`El vídeo pesa ${(file.size / 1024 / 1024).toFixed(0)} MB`, {
        description: "Tardará en cargar en el móvil. Lo ideal es menos de 8 MB.",
      });
    }
    setUploading(true);
    try {
      const url = await uploadVideo(file);
      setForm((f) => ({ ...f, extraImages: [...f.extraImages, url] }));
      toast.success("Vídeo añadido", { description: "Recuerda pulsar Guardar." });
    } catch (e) {
      toast.error("No se pudo subir el vídeo", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  }

  function moveExtra(index: number, dir: -1 | 1) {
    setForm((f) => {
      const arr = [...f.extraImages];
      const j = index + dir;
      if (j < 0 || j >= arr.length) return f;
      [arr[index], arr[j]] = [arr[j], arr[index]];
      return { ...f, extraImages: arr };
    });
  }

  async function handleComboUpload(field: "ringImageUrl" | "airpodsImageUrl") {
    const file = await pickFile();
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, "products");
      setForm((f) => ({ ...f, [field]: url }));
    } catch (e) {
      toast.error("No se pudo subir la imagen", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setUploading(false);
    }
  }

  // Solo las fundas de diseño (sin categoría y no personalizada) llevan "Combínalo".
  const formIsCase = !form.isCustom && !form.category;

  async function save() {
    if (!form.title.trim()) {
      toast.error("El nombre es obligatorio");
      return;
    }
    setSaving(true);
    try {
      await saveFn({
        data: {
          id: form.id,
          title: form.title.trim(),
          description: form.description,
          priceEuros: parseFloat(form.priceEuros) || 0,
          stock: parseInt(form.stock, 10) || 0,
          status: form.status,
          imageUrl: form.imageUrl,
          extraImages: form.extraImages,
          tags: form.category ? [form.category] : [],
          ...(formIsCase
            ? { ringImageUrl: form.ringImageUrl, airpodsImageUrl: form.airpodsImageUrl }
            : {}),
        },
      });
      await qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.success(form.id ? "Producto actualizado" : "Producto creado");
      setOpen(false);
    } catch (e) {
      toast.error("No se pudo guardar", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  // Sube/baja dentro de lo que se ve (p. ej. dentro de "Anillos"): se cambia
  // de sitio con el anterior/siguiente de la misma pestaña.
  async function move(index: number, dir: "up" | "down") {
    const arr = products.map((p) => p.id);
    const visibleIdx = shown.findIndex((p) => p.id === arr[index]);
    const neighbor = shown[dir === "up" ? visibleIdx - 1 : visibleIdx + 1];
    if (visibleIdx === -1 || !neighbor) return;
    const j = arr.indexOf(neighbor.id);
    if (j < 0) return;
    [arr[index], arr[j]] = [arr[j], arr[index]];
    setReordering(true);
    try {
      await orderFn({ data: { orderedIds: arr } });
      await qc.invalidateQueries({ queryKey: ["admin-products"] });
    } catch (e) {
      toast.error("No se pudo reordenar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setReordering(false);
    }
  }

  // Arrastrar: se reordena lo que se ve (la pestaña elegida) y el resto de
  // productos se queda en su sitio.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  async function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const shownIds = shown.map((p) => p.id);
    const from = shownIds.indexOf(String(active.id));
    const to = shownIds.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const newShown = arrayMove(shownIds, from, to);
    const full = products.map((p) => p.id);
    const slots = shownIds.map((id) => full.indexOf(id)).sort((a, b) => a - b);
    slots.forEach((slot, k) => {
      full[slot] = newShown[k];
    });
    // Se ve el cambio al instante mientras se guarda.
    const byId = new Map(products.map((p) => [p.id, p]));
    qc.setQueryData(["admin-products"], full.map((id) => byId.get(id)).filter(Boolean));
    setReordering(true);
    try {
      await orderFn({ data: { orderedIds: full } });
    } catch (err) {
      toast.error("No se pudo reordenar", { description: err instanceof Error ? err.message : undefined });
    } finally {
      await qc.invalidateQueries({ queryKey: ["admin-products"] });
      setReordering(false);
    }
  }

  async function remove(p: ProductRow) {
    if (!confirm(`¿Eliminar "${p.title}"? Esta acción no se puede deshacer.`)) return;
    try {
      await delFn({ data: { id: p.id } });
      await qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.success("Producto eliminado");
    } catch (e) {
      toast.error("No se pudo eliminar", {
        description: e instanceof Error ? e.message : undefined,
      });
    }
  }
  async function normalizeOneProduct(p: ProductRow) {
    if (!p.imageUrl) {
      toast.error("Este producto no tiene imagen.");
      return;
    }

    if (!confirm(`¿Convertir el fondo de "${p.title}" a blanco?`)) {
      return;
    }

    setNormalizing(true);

    try {
      const file = await normalizeImageToWhite(p.imageUrl);

      const newUrl = await uploadImage(file, "products");

      await updateImageFn({
        data: {
          productId: p.id,
          imageUrl: newUrl,
        },
      });

      await qc.invalidateQueries({ queryKey: ["admin-products"] });

      toast.success("Fondo convertido a blanco");
    } catch (e) {
      toast.error("No se pudo normalizar la imagen", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setNormalizing(false);
    }
  }
  // Solo tamaño, de una funda.
  async function equalizeOne(p: ProductRow) {
    if (!p.imageUrl) {
      toast.error("Este producto no tiene imagen.");
      return;
    }
    if (!confirm(`¿Poner "${p.title}" del mismo tamaño que las demás? El fondo no se toca.`)) return;
    setNormalizing(true);
    try {
      const file = await equalizeSize(await downloadImage(p.imageUrl));
      if (!file) {
        toast.message("Esta foto no tiene el fondo liso, así que se deja como está.");
        return;
      }
      const newUrl = await uploadImage(file, "products");
      await updateImageFn({ data: { productId: p.id, imageUrl: newUrl } });
      await qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.success("Tamaño igualado");
    } catch (e) {
      toast.error("No se pudo igualar la foto", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setNormalizing(false);
    }
  }

  // Solo tamaño, de todas las fundas (no toca accesorios ni la personalizada).
  async function equalizeAll() {
    const list = products.filter((p) => p.imageUrl && isCaseRow(p));
    if (list.length === 0) return;
    if (
      !confirm(
        `¿Poner las ${list.length} fundas del mismo tamaño? El fondo no se toca, y los accesorios tampoco. Las fotos sin fondo liso se dejan como están.`,
      )
    ) {
      return;
    }
    setNormalizing(true);
    let ok = 0;
    let skipped = 0;
    let failed = 0;
    const t = toast.loading(`Igualando tamaño… 0 / ${list.length}`);
    for (const [i, p] of list.entries()) {
      try {
        const file = await equalizeSize(await downloadImage(p.imageUrl));
        if (!file) {
          skipped++;
        } else {
          const newUrl = await uploadImage(file, "products");
          await updateImageFn({ data: { productId: p.id, imageUrl: newUrl } });
          ok++;
        }
      } catch {
        failed++;
      }
      toast.loading(`Igualando tamaño… ${i + 1} / ${list.length}`, { id: t });
    }
    await qc.invalidateQueries({ queryKey: ["admin-products"] });
    toast.success(
      `Listo: ${ok} fundas igualadas` +
        (skipped ? `, ${skipped} sin fondo liso (sin tocar)` : "") +
        (failed ? `, ${failed} con error` : ""),
      { id: t },
    );
    setNormalizing(false);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Productos</h2>
          <p className="text-sm text-muted-foreground">Gestiona catálogo, precios y stock.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={equalizeAll}
            disabled={normalizing || products.length === 0}
            className="gap-2"
            title="Todas las fundas del mismo tamaño (el fondo no se toca)"
          >
            {normalizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Maximize2 className="h-4 w-4" />} Igualar tamaño de las fundas
          </Button>
          <Button onClick={openCreate} className="gap-2">
            <Plus className="h-4 w-4" /> Nuevo producto
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-lg border border-dashed py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-muted-foreground" strokeWidth={1} />
          <p className="mt-3 text-sm text-muted-foreground">Aún no hay productos. Crea el primero.</p>
        </div>
      ) : (
        <>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {KIND_TABS.filter((t) => t.key === "all" || (kindCounts[t.key] ?? 0) > 0).map((t) => {
            const count = t.key === "all" ? products.length : kindCounts[t.key] ?? 0;
            const active = activeKind === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setKind(t.key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-espresso bg-espresso text-ivory"
                    : "border-border bg-background text-foreground/80 hover:bg-secondary"
                }`}
              >
                {t.label} <span className={active ? "opacity-70" : "text-muted-foreground"}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="relative mb-4 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="p-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre…"
            className="pl-9"
          />
        </div>
        {shown.length === 0 && (
          <p className="mb-4 text-sm text-muted-foreground">Nada con ese nombre en esta pestaña. Prueba con otra palabra o pulsa "Todos".</p>
        )}
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="w-8 p-3" aria-label="Mover" />
                <th className="p-3">Producto</th>
                <th className="p-3">Precio</th>
                <th className="p-3">Stock</th>
                <th className="p-3">Estado</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={shown.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <tbody>
              {shown.map((p) => {
                const index = products.indexOf(p);
                const visibleIndex = shown.indexOf(p);
                return (
                <SortableRow key={p.id} id={p.id} disabled={!!q || reordering}>
                  {(handle) => (
                  <>
                  <td className="py-3 pl-2 pr-0">{handle}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded bg-secondary">
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt={p.title} className="h-full w-full object-cover" />
                        ) : (
                          <ImageOff className="m-3 h-6 w-6 text-muted-foreground" strokeWidth={1} />
                        )}
                      </div>
                      <div>
                        <div className="font-medium">{p.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.handle}
                          {p.isCustom && (
                            <span className="ml-2 rounded bg-espresso/10 px-1.5 py-0.5 text-espresso">
                              Personalizada
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 tabular-nums">{formatPrice(p.priceCents / 100, "EUR")}</td>
                  <td className="p-3 tabular-nums">
                    {p.isCustom ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className={p.stock === 0 ? "text-destructive" : ""}>{p.stock}</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${
                        p.status === "active"
                          ? "bg-green-100 text-green-800"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {p.status === "active" ? "Publicado" : p.status === "draft" ? "Borrador" : "Archivado"}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={visibleIndex === 0 || reordering || !!q}
                        onClick={() => move(index, "up")}
                        aria-label="Subir"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
  variant="ghost"
  size="icon"
  disabled={visibleIndex === shown.length - 1 || reordering || !!q}
  onClick={() => move(index, "down")}
  aria-label="Bajar"
>
  <ArrowDown className="h-4 w-4" />
</Button>

<Button
  variant="ghost"
  size="icon"
  onClick={() => equalizeOne(p)}
  disabled={normalizing}
  aria-label="Igualar tamaño"
  title="Mismo tamaño que las demás (el fondo no se toca)"
>
  <Maximize2 className="h-4 w-4" />
</Button>

<Button
  variant="ghost"
  size="icon"
  onClick={() => normalizeOneProduct(p)}
  disabled={normalizing}
  aria-label="Fondo blanco"
  title="Convertir fondo a blanco"
>
  ✨
</Button>

<Button
  variant="ghost"
  size="icon"
  onClick={() => openEdit(p)}
  aria-label="Editar"
>
  <Pencil className="h-4 w-4" />
</Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(p)}
                        aria-label="Eliminar"
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                  </>
                  )}
                </SortableRow>
                );
              })}
            </tbody>
            </SortableContext>
            </DndContext>
          </table>
        </div>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar producto" : "Nuevo producto"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="p-title">Nombre</Label>
              <Input
                id="p-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="p-desc">Descripción</Label>
              <textarea
                id="p-desc"
                rows={3}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="p-category">Categoría</Label>
              <select
                id="p-category"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as FormState["category"] })}
              >
                <option value="">Sin categoría</option>
                <option value="accesorios">Accesorios</option>
                <option value="colgantes">Cuerdas para el móvil</option>
                <option value="protectores">Protectores</option>
                <option value="cargadores">Cargadores</option>
                <option value="anillos">Anillos MagSafe</option>
                <option value="airpods">Fundas AirPods</option>
                <option value="otros">Otros accesorios</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="p-price">Precio (€)</Label>
                <Input
                  id="p-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.priceEuros}
                  onChange={(e) => setForm({ ...form, priceEuros: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="p-stock">Stock {form.isCustom && "(no aplica)"}</Label>
                <Input
                  id="p-stock"
                  type="number"
                  min="0"
                  disabled={form.isCustom}
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="p-status">Estado</Label>
              <select
                id="p-status"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as FormState["status"] })}
              >
                <option value="active">Publicado</option>
                <option value="draft">Borrador (oculto)</option>
                <option value="archived">Archivado</option>
              </select>
            </div>
            <div>
              <Label>Imagen</Label>
              <div className="mt-1 flex items-center gap-3">
                <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded border bg-secondary">
                  {form.imageUrl ? (
                    <img src={form.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImageOff className="m-5 h-6 w-6 text-muted-foreground" strokeWidth={1} />
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleUpload}
                  disabled={uploading}
                  className="gap-2"
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Subir imagen
                </Button>
              </div>
              <Input
                className="mt-2"
                placeholder="…o pega una URL de imagen"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              />
            </div>

            <div className="rounded-lg border border-dashed p-3">
              <Label>Más fotos y vídeos (galería)</Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Salen en la ficha del producto, detrás de la principal: puesta en el móvil, detalle, por detrás…
                Puedes elegir varias fotos a la vez. Los vídeos (MP4, cortos y de menos de 8 MB) se ven solos,
                sin sonido y en bucle. Ordénalos con las flechas.
              </p>
              {form.extraImages.length > 0 && (
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {form.extraImages.map((url, i) => (
                    <div key={url + i} className="overflow-hidden rounded border bg-secondary">
                      {isVideoUrl(url) ? (
                        <div className="relative">
                          <video src={`${url}#t=0.5`} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />
                          <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">▶ Vídeo</span>
                        </div>
                      ) : (
                        <img src={url} alt="" className="aspect-square w-full object-cover" />
                      )}
                      <div className="flex items-center justify-between px-1 py-0.5">
                        <button
                          type="button"
                          onClick={() => moveExtra(i, -1)}
                          disabled={i === 0}
                          className="p-1 disabled:opacity-30"
                          aria-label="Mover antes"
                        >
                          <ArrowUp className="h-3.5 w-3.5 -rotate-90" />
                        </button>
                        <span className="text-[11px] text-muted-foreground">{i + 2}</span>
                        <button
                          type="button"
                          onClick={() => moveExtra(i, 1)}
                          disabled={i === form.extraImages.length - 1}
                          className="p-1 disabled:opacity-30"
                          aria-label="Mover después"
                        >
                          <ArrowDown className="h-3.5 w-3.5 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((f) => ({ ...f, extraImages: f.extraImages.filter((_, k) => k !== i) }))
                          }
                          className="p-1 text-destructive"
                          aria-label="Quitar foto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExtraUpload}
                disabled={uploading}
                className="mt-3 gap-1"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Añadir foto
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExtraVideoUpload}
                disabled={uploading}
                className="ml-2 mt-3 gap-1"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Añadir vídeo
              </Button>
            </div>

            {formIsCase && (
              <div className="rounded-lg border border-dashed p-3">
                <Label>Combínalo (opcional)</Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sube la foto del anillo MagSafe y/o de la funda de AirPods con este mismo diseño. Si no subes
                  nada, en esta funda no sale el bloque "Combínalo".
                </p>
                {([
                  { field: "ringImageUrl", label: "Anillo MagSafe" },
                  { field: "airpodsImageUrl", label: "Funda AirPods" },
                ] as const).map((c) => (
                  <div key={c.field} className="mt-3 flex items-center gap-3">
                    <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded border bg-secondary">
                      {form[c.field] ? (
                        <img src={form[c.field]} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <ImageOff className="m-4 h-6 w-6 text-muted-foreground" strokeWidth={1} />
                      )}
                    </div>
                    <div className="flex-1 text-sm font-medium">{c.label}</div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleComboUpload(c.field)}
                      disabled={uploading}
                      className="gap-1"
                    >
                      <Upload className="h-3.5 w-3.5" /> {form[c.field] ? "Cambiar" : "Subir foto"}
                    </Button>
                    {form[c.field] && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setForm((f) => ({ ...f, [c.field]: "" }))}
                      >
                        Quitar
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
