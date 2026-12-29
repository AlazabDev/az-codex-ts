function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Supabase's gateway verifies the bearer JWT before this function runs.
 * Requiring the matching service-role apikey keeps browser user JWTs from
 * calling the privileged Ollama proxy directly.
 */
export function isPrivilegedProxyRequest(
  authorization: string | null,
  apiKey: string | null,
): boolean {
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization ?? "");
  const token = match?.[1];
  if (!token || apiKey !== token) return false;

  const payloadSegment = token.split(".")[1];
  if (!payloadSegment) return false;

  try {
    const base64 = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(payload) && payload["role"] === "service_role";
  } catch {
    return false;
  }
}