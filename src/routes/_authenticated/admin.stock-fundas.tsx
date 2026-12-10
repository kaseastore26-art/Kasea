import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getCaseStockByTypePublic,
  updateCaseModelStock,
  type CaseStockByType,
} from "@/lib/case-stock.functions";
import { PHONE_MODELS } from "@/lib/phone-models";

export const Route = createFileRoute("/_authenticated/admin/stock-fundas")({
  component: StockFundasPage,
});

type Kind = "normal" | "magsafe";

function StockFundasPage() {
  const [stock, setStock] = useState<CaseStockByType>({ normal: {}, magsafe: {} });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    loadStock();
  }, []);

  async function loadStock() {
    try {
      setLoading(true);
      setMessage("");
      setStock(await getCaseStockByTypePublic());
    } catch (error) {
      console.error(error);
      setMessage(`❌ Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setLoading(false);
    }
  }

  async function saveStock(model: string, kind: Kind, value: string) {
    const newStock = Number(value);
    if (!Number.isInteger(newStock) || newStock < 0) {
      setMessage("❌ El stock debe ser un número entero igual o mayor que 0.");
      return;
    }
    const key = `${model}|${kind}`;
    try {
      setSaving(key);
      setMessage("");
      await updateCaseModelStock({ data: { model, stock: newStock, kind } });
      setStock((cur) => ({ ...cur, [kind]: { ...cur[kind], [model]: newStock } }));
      setMessage(`✅ Stock ${kind === "magsafe" ? "MagSafe" : "normal"} de ${model}: ${newStock}.`);
    } catch (error) {
      console.error(error);
      const msg = error instanceof Error ? error.message : String(error);
      setMessage(
        msg.includes("stock_magsafe")
          ? "❌ Falta preparar la base de datos para MagSafe (el SQL de stock_magsafe)."
          : `❌ Error: ${msg}`,
      );
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold">📱 Stock de fundas</h1>
        <p className="mt-4 text-gray-500">Cargando stock...</p>
      </div>
    );
  }

  const iphoneModels = PHONE_MODELS.iPhone ?? [];

  const cell = (model: string, kind: Kind) => {
    const key = `${model}|${kind}`;
    const id = `stock-${kind}-${model}`;
    return (
      <div className="flex items-center gap-2">
        <input
          key={`${id}-${stock[kind][model] ?? 0}`}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          defaultValue={stock[kind][model] ?? 0}
          id={id}
          className="w-20 rounded-lg border px-3 py-2"
        />
        <button
          type="button"
          disabled={saving === key}
          onClick={() => {
            const input = document.getElementById(id) as HTMLInputElement | null;
            saveStock(model, kind, input?.value ?? "0");
          }}
          className="rounded-lg bg-black px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {saving === key ? "..." : "Guardar"}
        </button>
      </div>
    );
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">📱 Stock de fundas</h1>
        <p className="mt-2 text-sm text-gray-500">
          Unidades físicas por modelo de iPhone. Cada stock es compartido por todos los diseños (también las
          personalizadas). Normal y MagSafe van por separado: si un modelo tiene 0, en la web sale "agotado ·
          estamos reponiendo".
        </p>
      </div>

      {message && <div className="mb-5 rounded-lg border bg-white p-3 text-sm">{message}</div>}

      <div className="overflow-x-auto rounded-xl border bg-white">
        <div className="grid min-w-[560px] grid-cols-[1fr_170px_170px] gap-4 border-b bg-gray-50 px-5 py-3 text-sm font-semibold">
          <div>Modelo</div>
          <div>Normal</div>
          <div>MagSafe 🧲</div>
        </div>
        {iphoneModels.map((model) => (
          <div
            key={model}
            className="grid min-w-[560px] grid-cols-[1fr_170px_170px] items-center gap-4 border-b px-5 py-3 last:border-b-0"
          >
            <div className="font-medium">{model}</div>
            {cell(model, "normal")}
            {cell(model, "magsafe")}
          </div>
        ))}
      </div>
    </div>
  );
}
