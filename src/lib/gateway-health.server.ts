import {
  normalizeGatewayUrl,
  parseAllowedGatewayOrigins,
  type GatewayHealthCheck,
  type GatewayHealthResult,
} from "@/lib/gateway-health";

const HEALTH_PATHS = ["healthz", "readyz"] as const;

export function gatewayAllowedOrigins(): string[] {
  return parseAllowedGatewayOrigins(process.env["GATEWAY_HEALTH_ALLOWED_ORIGINS"]);
}

export async function probeGateway(
  value: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GatewayHealthResult> {
  const url = normalizeGatewayUrl(value);
  const checks = await Promise.all(
    HEALTH_PATHS.map(async (path): Promise<GatewayHealthCheck> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetchImpl(`${url}/${path}`, {
          method: "GET",
          redirect: "manual",
          cache: "no-store",
          headers: { Accept: "application/json, text/plain" },
          signal: controller.signal,
        });
        if (response.status >= 300 && response.status < 400) {
          return { path, status: response.status, ok: false, detail: "Unexpected redirect." };
        }
        const detail = (await response.text()).trim().slice(0, 180);
        return {
          path,
          status: response.status,
          ok: response.ok,
          detail: detail || response.statusText,
        };
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        const detail =
          name === "TimeoutError" || name === "AbortError"
            ? "The request timed out."
            : "The gateway could not be reached from the server.";
        return { path, status: null, ok: false, detail };
      } finally {
        clearTimeout(timeout);
      }
    }),
  );
  return { url, checks };
}
