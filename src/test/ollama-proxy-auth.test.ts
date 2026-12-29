import { describe, expect, it } from "vitest";
import { isPrivilegedProxyRequest } from "../../supabase/functions/ollama-proxy/security";

function tokenWithRole(role: string) {
  const payload = btoa(JSON.stringify({ role }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `header.${payload}.signature`;
}

describe("Ollama proxy caller authorization", () => {
  it("accepts only a matching server service-role token", () => {
    const token = tokenWithRole("service_role");
    expect(isPrivilegedProxyRequest(`Bearer ${token}`, token)).toBe(true);
  });

  it.each(["authenticated", "anon", "", "unknown"])(
    "rejects a caller with the %s role",
    (role) => {
      const token = tokenWithRole(role);
      expect(isPrivilegedProxyRequest(`Bearer ${token}`, token)).toBe(false);
    },
  );

  it("rejects missing, mismatched, and malformed credentials", () => {
    const serviceToken = tokenWithRole("service_role");
    expect(isPrivilegedProxyRequest(null, serviceToken)).toBe(false);
    expect(isPrivilegedProxyRequest(`Bearer ${serviceToken}`, "another-key")).toBe(false);
    expect(isPrivilegedProxyRequest("Bearer not-a-jwt", "not-a-jwt")).toBe(false);
  });
});