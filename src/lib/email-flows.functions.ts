/* eslint-disable @typescript-eslint/no-explicit-any */
// Admin → Correos automáticos: encender/apagar, ver números y enviarse pruebas.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(context: unknown) {
  const ctx = context as { supabase: any; userId: string };
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId).eq("role", "admin").maybeSingle();
  if (!data) throw new Error("Forbidden");
  return ctx;
}

export const getEmailFlowsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = await assertAdmin(context);
    const { flowStats } = await import("@/lib/email-flows.server");
    const stats = await flowStats();
    const claims = (ctx as any).claims ?? {};
    return { ...stats, adminEmail: typeof claims.email === "string" ? claims.email : "" };
  });

export const setEmailFlowEnabledAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ flow: z.enum(["welcome", "cart", "post"]), enabled: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;
    const { error } = await sb
      .from("email_flow_settings")
      .upsert({ flow: data.flow, enabled: data.enabled, updated_at: new Date().toISOString() }, { onConflict: "flow" });
    if (error) throw new Error(error.message);
    // Primera vez que se encienden: solo cuentan los pedidos desde ahora.
    if (data.enabled) {
      await sb.from("email_flow_settings").update({ enabled_since: new Date().toISOString() }).eq("flow", data.flow).is("enabled_since", null);
    }
    return { ok: true };
  });

export const sendEmailFlowTestAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ flow: z.enum(["welcome", "cart", "post"]), step: z.number().int().min(1).max(7), to: z.string().email().max(200) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { sendTestEmail } = await import("@/lib/email-flows.server");
    const ok = await sendTestEmail(data.flow, data.step, data.to);
    return { ok };
  });
