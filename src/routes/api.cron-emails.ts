// Reloj de los correos automáticos: Supabase (pg_cron) llama aquí cada 10 min.
// Protegido con la clave CRON_SECRET (variable de entorno en Render).
import { createFileRoute } from "@tanstack/react-router";

async function handle(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("CRON_SECRET no configurada", { status: 500 });
  const auth = request.headers.get("authorization") ?? "";
  if (auth !== `Bearer ${secret}`) return new Response("No autorizado", { status: 401 });
  try {
    const { runEmailFlows } = await import("@/lib/email-flows.server");
    const res = await runEmailFlows();
    return Response.json(res);
  } catch (e) {
    console.error("[cron-correos]", e);
    return new Response("Error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/cron-emails")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => handle(request),
      GET: async ({ request }: { request: Request }) => handle(request),
    },
  },
});
