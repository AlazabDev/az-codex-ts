import { describe, expect, it } from "vitest";

import {
  DEFAULT_GATEWAY_URL,
  isGatewayUrlAllowed,
  normalizeGatewayUrl,
  parseAllowedGatewayOrigins,
} from "@/lib/gateway-health";

describe("gateway address", () => {
  it("uses the archived public gateway as the default", () => {
    expect(DEFAULT_GATEWAY_URL).toBe("https://codex.alazab.com");
  });

  it("normalizes an HTTPS origin and keeps a deployment path", () => {
    expect(normalizeGatewayUrl(" https://codex.example.com/codex/ ")).toBe(
      "https://codex.example.com/codex",
    );
  });

  it("rejects insecure HTTP addresses", () => {
    expect(() => normalizeGatewayUrl("http://codex.example.com")).toThrow("Use an HTTPS address");
  });

  it("rejects credentials embedded in an address", () => {
    expect(() => normalizeGatewayUrl("https://user:secret@codex.example.com")).toThrow(
      "Remove any username or password",
    );
  });

  it("keeps only configured gateway origins for server-side checks", () => {
    expect(parseAllowedGatewayOrigins(undefined)).toEqual(["https://codex.alazab.com"]);
    expect(
      parseAllowedGatewayOrigins(
        "https://codex.alazab.com, not a url ,https://staging.example.com/path",
      ),
    ).toEqual(["https://codex.alazab.com", "https://staging.example.com"]);
  });

  it("allows only URLs on approved origins", () => {
    const allowed = parseAllowedGatewayOrigins(
      "https://codex.alazab.com,https://staging.example.com",
    );
    expect(isGatewayUrlAllowed("https://codex.alazab.com", allowed)).toBe(true);
    expect(isGatewayUrlAllowed("https://codex.alazab.com/codex", allowed)).toBe(true);
    expect(isGatewayUrlAllowed("https://evil.example.com", allowed)).toBe(false);
    expect(isGatewayUrlAllowed("https://codex.alazab.com.evil.example.com", allowed)).toBe(false);
  });
});
