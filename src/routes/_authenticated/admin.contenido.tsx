import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Loader2, Type, Upload, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getSiteContentAdmin, updateSiteContent } from "@/lib/admin-catalog.functions";
import { SITE_CONTENT_FIELDS, SITE_CONTENT_DEFAULTS } from "@/lib/site-content";
import { pickVideo, uploadVideo } from "@/lib/admin-upload";

export const Route = createFileRoute("/_authenticated/admin/contenido")({
  component: AdminContenido,
});

function AdminContenido() {
  const qc = useQueryClient();
  const getFn = useServerFn(getSiteContentAdmin);
  const saveFn = useServerFn(updateSiteContent);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-content"],
    queryFn: () => getFn(),
  });

  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      const merged: Record<string, string> = {};
      for (const f of SITE_CONTENT_FIELDS) {
        merged[f.key] = data[f.key] ?? SITE_CONTENT_DEFAULTS[f.key] ?? "";
      }
      setValues(merged);
    }
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      const entries = SITE_CONTENT_FIELDS.map((f) => ({ key: f.key, value: values[f.key] ?? "" }));
      await saveFn({ data: { entries } });
      await qc.invalidateQueries({ queryKey: ["admin-content"] });
      await qc.invalidateQueries({ queryKey: ["site-content"] });
      toast.success("Textos guardados");
    } catch (e) {
      toast.error("No se pudo guardar", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h2 className="font-display text-2xl">Textos de la web</h2>
        <p className="text-sm text-muted-foreground">
          Cambia los textos destacados de la portada y la cinta de anuncio (ideal para temporadas o
          campañas) y los <strong>datos legales</strong> (Términos y Política de Privacidad). Los cambios
          se aplican en la web al guardar; la fecha de "última actualización" de las páginas legales se
          pone sola.
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border bg-card p-6">
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Type className="h-4 w-4" /> Estos textos se muestran en la portada de la tienda.
          </div>
          {SITE_CONTENT_FIELDS.map((f) => (
            <div key={f.key}>
              <Label htmlFor={f.key}>{f.label}</Label>
              {f.kind === "toggle" ? (
                <div className="mt-2 flex items-center gap-3">
                  <Switch
                    id={f.key}
                    checked={(values[f.key] ?? "") === "si"}
                    onCheckedChange={(on) => setValues((v) => ({ ...v, [f.key]: on ? "si" : "no" }))}
                  />
                  <span className="text-sm">{(values[f.key] ?? "") === "si" ? "Encendida" : "Apagada"}</span>
                </div>
              ) : f.kind === "video" ? (
                <VideoField
                  value={values[f.key] ?? ""}
                  onChange={(url) => setValues((v) => ({ ...v, [f.key]: url }))}
                />
              ) : f.multiline ? (
                <textarea
                  id={f.key}
                  rows={3}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              ) : (
                <Input
                  id={f.key}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              )}
              {f.help && <p className="mt-1 text-xs text-muted-foreground">{f.help}</p>}
            </div>
          ))}
          <div className="pt-2">
            <Button onClick={save} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function VideoField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [uploading, setUploading] = useState(false);

  async function choose() {
    const file = await pickVideo();
    if (!file) return;
    if (file.type === "video/quicktime") {
      toast.warning("Es un vídeo .MOV del iPhone", {
        description: "Puede que no se vea en algunos ordenadores. Si puedes, expórtalo en MP4 (por ejemplo desde CapCut).",
      });
    }
    setUploading(true);
    try {
      const url = await uploadVideo(file);
      onChange(url);
      toast.success("Vídeo subido", { description: "Dale a “Guardar cambios” para que salga en la web." });
    } catch (e) {
      toast.error("No se pudo subir el vídeo", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mt-1 space-y-2">
      {value ? (
        <video src={value} controls playsInline preload="metadata" className="max-h-72 rounded-md border bg-black" />
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay vídeo.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={choose} disabled={uploading} className="gap-2">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? "Subiendo… (no cierres la página)" : value ? "Cambiar vídeo" : "Subir vídeo"}
        </Button>
        {value && !uploading && (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange("")} className="gap-2 text-destructive hover:text-destructive">
            <Trash2 className="h-4 w-4" /> Quitar vídeo
          </Button>
        )}
      </div>
    </div>
  );
}
