import { useState, type FormEvent } from "react";
import { CheckCircle2, CircleAlert, Loader2, Wifi } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  checkGatewayHealth,
  DEFAULT_GATEWAY_URL,
  loadGatewayUrl,
  normalizeGatewayUrl,
  saveGatewayUrl,
  type GatewayHealthResult,
} from "@/lib/gateway-health";

export function GatewayHealthCard() {
  const [url, setUrl] = useState(() => {
    try {
      return loadGatewayUrl();
    } catch {
      return DEFAULT_GATEWAY_URL;
    }
  });
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<GatewayHealthResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecking(true);
    setError(null);
    setResult(null);
    try {
      const normalized = normalizeGatewayUrl(url);
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const next = await checkGatewayHealth(normalized, session?.access_token);
      saveGatewayUrl(normalized);
      setUrl(normalized);
      setResult(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر فحص البوابة.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <section aria-labelledby="gateway-health-heading" className="mt-10 border-t border-border pt-7">
      <h2 id="gateway-health-heading" className="text-xl font-semibold">
        بوابة Codex (Rust Gateway)
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        يُفحص <code dir="ltr">/healthz</code> و<code dir="ltr">/readyz</code> من الخادم لتجاوز قيود
        CORS في المتصفح. يُسمح بفحص النطاقات المعتمدة فقط.
      </p>
      <form onSubmit={check} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-2">
          <Label htmlFor="gateway-url">عنوان البوابة</Label>
          <Input
            id="gateway-url"
            dir="ltr"
            value={url}
            placeholder={DEFAULT_GATEWAY_URL}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={checking}>
          {checking ? <Loader2 className="animate-spin" /> : <Wifi />}
          {checking ? "جارٍ الفحص…" : "فحص الحالة"}
        </Button>
      </form>
      <div aria-live="polite" className="mt-4">
        {error && (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="size-4 shrink-0" />
            {error}
          </p>
        )}
        {result && (
          <div className="space-y-2">
            {result.checks.map((item) => (
              <div
                key={item.path}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3"
              >
                <span dir="ltr" className="font-mono text-sm">
                  /{item.path}
                </span>
                <span
                  className={`flex min-w-0 items-center gap-2 text-sm ${
                    item.ok ? "text-brand-text" : "text-destructive"
                  }`}
                >
                  {item.ok ? (
                    <CheckCircle2 className="size-4 shrink-0" />
                  ) : (
                    <CircleAlert className="size-4 shrink-0" />
                  )}
                  <span className="break-all">
                    {item.status ?? "—"} · {item.detail}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
