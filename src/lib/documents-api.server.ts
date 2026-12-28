import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/integrations/supabase/env";
import type { Database } from "@/integrations/supabase/types";

export type AuthenticatedDocumentRequest = {
  supabase: SupabaseClient<Database>;
  userId: string;
};

export function documentJsonError(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function authenticateDocumentRequest(
  request: Request,
): Promise<{ auth: AuthenticatedDocumentRequest } | { response: Response }> {
  const token = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();
  if (!token)
    return { response: documentJsonError(401, "يجب تسجيل الدخول لاستخدام أدوات المستندات.") };

  const { url: supabaseUrl, publishableKey: supabaseKey } = getSupabaseEnv();
  if (!supabaseUrl || !supabaseKey) {
    return { response: documentJsonError(500, "إعدادات الخادم غير مكتملة.") };
  }

  const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { response: documentJsonError(401, "انتهت الجلسة. سجّل الدخول مجدداً للمتابعة.") };
  }

  return { auth: { supabase, userId: data.user.id } };
}
