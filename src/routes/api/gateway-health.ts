import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getSupabaseEnv } from "@/integrations/supabase/env";
import { isGatewayUrlAllowed, normalizeGatewayUrl } from "@/lib/gateway-health";
import { gatewayAllowedOrigins, probeGateway } from "@/lib/gateway-health.server";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/gateway-health")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers
          .get("authorization")
          ?.replace(/^Bearer\s+/i, "")
          .trim();
        if (!token) return json(401, { error: "يجب تسجيل الدخول لفحص البوابة." });

        const { url: supabaseUrl, publishableKey: supabaseKey } = getSupabaseEnv();
        if (!supabaseUrl || !supabaseKey) return json(500, { error: "إعدادات الخادم غير مكتملة." });

        const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
        });
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data.user) return json(401, { error: "جلسة غير صالحة." });

        let body: { url?: unknown };
        try {
          body = (await request.json()) as { url?: unknown };
        } catch {
          return json(400, { error: "طلب غير صالح." });
        }
        if (typeof body.url !== "string" || body.url.length > 300) {
          return json(400, { error: "عنوان البوابة غير صالح." });
        }

        let normalized: string;
        try {
          normalized = normalizeGatewayUrl(body.url);
        } catch (err) {
          return json(400, {
            error: err instanceof Error ? err.message : "عنوان البوابة غير صالح.",
          });
        }
        if (!isGatewayUrlAllowed(normalized, gatewayAllowedOrigins())) {
          return json(403, {
            error:
              "هذا النطاق غير مسموح لفحص الحالة من الخادم. أضف نطاقه إلى GATEWAY_HEALTH_ALLOWED_ORIGINS.",
          });
        }

        try {
          return json(200, await probeGateway(normalized));
        } catch {
          return json(502, { error: "تعذر فحص البوابة." });
        }
      },
    },
  },
});
