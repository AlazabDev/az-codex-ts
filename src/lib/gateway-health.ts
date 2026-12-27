export const DEFAULT_GATEWAY_URL = "https://codex.alazab.com";

const STORAGE_KEY = "az-codex.gateway-url";
const HEALTH_PATHS = ["healthz", "readyz"] as const;

export type GatewayHealthCheck = {
  path: (typeof HEALTH_PATHS)[number];
  status: number | null;
  ok: boolean;
  detail: string;
};

export type GatewayHealthResult = {
  url: string;
  checks: GatewayHealthCheck[];
};

export function normalizeGatewayUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Enter the public HTTPS address of your Codex gateway.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a complete address, such as https://codex.example.com.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Use an HTTPS address so gateway details are not sent over an unprotected connection.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Remove any username or password from the address; credentials should never be part of a URL.");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("Remove the query string or fragment from the address.");
  }

  const path = parsed.pathname.replace(/\/+$/u, "");
  return `${parsed.origin}${path}`;
}

export function parseAllowedGatewayOrigins(raw: string | undefined): string[] {
  const origins = new Set<string>();
  for (const value of (raw ?? "").split(",")) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed entries; the default gateway stays enforced.
    }
  }
  if (origins.size === 0) origins.add(new URL(DEFAULT_GATEWAY_URL).origin);
  return [...origins];
}

export function isGatewayUrlAllowed(value: string, allowedOrigins: readonly string[]): boolean {
  try {
    return allowedOrigins.includes(new URL(value).origin);
  } catch {
    return false;
  }
}

export function loadGatewayUrl() {
  if (typeof window === "undefined") return DEFAULT_GATEWAY_URL;
  return window.localStorage.getItem(STORAGE_KEY) ?? DEFAULT_GATEWAY_URL;
}

export function saveGatewayUrl(value: string) {
  const normalized = normalizeGatewayUrl(value);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  }
  return normalized;
}

export async function checkGatewayHealth(value: string, accessToken?: string): Promise<GatewayHealthResult> {
  const url = normalizeGatewayUrl(value);
  let response: Response;
  try {
    response = await fetch("/api/gateway-health", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ url }),
      cache: "no-store",
    });
  } catch {
    throw new Error("تعذر الوصول إلى خدمة فحص البوابة.");
  }
  const payload = (await response.json().catch(() => null)) as
    | ({ error?: string } & Partial<GatewayHealthResult>)
    | null;
  if (!response.ok) throw new Error(payload?.error ?? "تعذر فحص البوابة.");
  if (typeof payload?.url !== "string" || !Array.isArray(payload.checks)) {
    throw new Error("استجابة فحص البوابة غير صالحة.");
  }
  return { url: payload.url, checks: payload.checks };
}
