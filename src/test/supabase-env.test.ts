import { describe, expect, it } from "vitest";
import {
  expandEnvAlias,
  resolveSupabaseEnv,
  resolveSupabaseServiceRoleKey,
} from "@/integrations/supabase/env";

const KEY = "sb_publishable_test_key";

describe("resolveSupabaseEnv", () => {
  it("uses direct canonical credentials", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: KEY,
      SUPABASE_PROJECT_ID: "abc",
    });
    expect(env).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: KEY,
      projectId: "abc",
    });
  });

  it("follows process.env alias chains declared in Vercel variables", () => {
    const env = resolveSupabaseEnv({
      VITE_SUPABASE_URL: "process.env.SUPABASE_URL_3",
      VITE_SUPABASE_PUBLISHABLE_KEY: "process.env.SUPABASE_PUBLISHABLE_KEY_3",
      VITE_SUPABASE_PROJECT_ID: "process.env.SUPABASE_PROJECT_ID_2",
      SUPABASE_URL_3: "process.env.SUPABASE_URL_2",
      SUPABASE_PUBLISHABLE_KEY_3: "process.env.SUPABASE_PUBLISHABLE_KEY_2",
      SUPABASE_URL_2: "https://abc.supabase.co",
      SUPABASE_PUBLISHABLE_KEY_2: KEY,
      SUPABASE_PROJECT_ID_2: "abc",
    });
    expect(env).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: KEY,
      projectId: "abc",
    });
  });

  it("resolves the full Vercel alias block, including suffixed aliases", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_PROJECT_ID: "process.env.SUPABASE_PROJECT_ID_2",
      SUPABASE_PUBLISHABLE_KEY: "process.env.SUPABASE_PUBLISHABLE_KEY_3",
      SUPABASE_URL: "process.env.SUPABASE_URL_3",
      VITE_SUPABASE_PROJECT_ID: "process.env.SUPABASE_PROJECT_ID_2",
      VITE_SUPABASE_PUBLISHABLE_KEY: "process.env.SUPABASE_PUBLISHABLE_KEY_3",
      VITE_SUPABASE_URL: "process.env.SUPABASE_URL_3",
      SUPABASE_URL_3: "process.env.SUPABASE_URL_2",
      SUPABASE_PUBLISHABLE_KEY_3: "process.env.SUPABASE_PUBLISHABLE_KEY_2",
      SUPABASE_URL_2: "https://abc.supabase.co",
      SUPABASE_PUBLISHABLE_KEY_2: KEY,
      SUPABASE_PROJECT_ID_2: "abc",
    });
    expect(env).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: KEY,
      projectId: "abc",
    });
  });

  it("skips unresolved aliases and broken values", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_URL: "process.env.SUPABASE_URL_3",
      SUPABASE_PUBLISHABLE_KEY: "process.env.SUPABASE_PUBLISHABLE_KEY_3",
      SUPABASE_URL_2: "https://abc.supabase.co",
      SUPABASE_PUBLISHABLE_KEY_2: KEY,
    });
    expect(env.url).toBe("https://abc.supabase.co");
    expect(env.publishableKey).toBe(KEY);
  });

  it("stops on self-referencing aliases", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_URL: "process.env.SUPABASE_URL",
      SUPABASE_PUBLISHABLE_KEY: "process.env.SUPABASE_PUBLISHABLE_KEY",
    });
    expect(env.url).toBeUndefined();
    expect(env.publishableKey).toBeUndefined();
  });

  it("prefers canonical variables and fills a missing key from fallback names", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_URL: "https://first.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_URL_2: "https://second.supabase.co",
      SUPABASE_PUBLISHABLE_KEY_2: KEY,
    });
    expect(env).toMatchObject({ url: "https://first.supabase.co", publishableKey: KEY });
  });

  it("rejects values that are not http urls", () => {
    const env = resolveSupabaseEnv({
      SUPABASE_URL: "process.env.SUPABASE_URL_3",
      SUPABASE_PUBLISHABLE_KEY: KEY,
    });
    expect(env.url).toBeUndefined();
    expect(env.publishableKey).toBe(KEY);
  });

  it("expands braces syntax and trims whitespace", () => {
    expect(expandEnvAlias({ OTHER: " value ", TARGET: "${OTHER}" }, " process.env.TARGET ")).toBe("value");
  });
});

describe("resolveSupabaseServiceRoleKey", () => {
  const SECRET = "sb_secret_test_key";

  it("prefers SUPABASE_SERVICE_ROLE_KEY and follows aliases", () => {
    expect(
      resolveSupabaseServiceRoleKey({
        SUPABASE_SERVICE_ROLE_KEY: "process.env.SUPABASE_SERVICE_ROLE_KEY_2",
        SUPABASE_SERVICE_ROLE_KEY_2: SECRET,
      }),
    ).toBe(SECRET);
  });

  it("falls back to the new secret key", () => {
    expect(resolveSupabaseServiceRoleKey({ SUPABASE_SECRET_KEY: SECRET })).toBe(SECRET);
  });

  it("falls back to the suffixed service role variable available in preview", () => {
    expect(resolveSupabaseServiceRoleKey({ SUPABASE_SERVICE_ROLE_KEY_2: SECRET })).toBe(SECRET);
  });

  it("ignores self-referencing aliases", () => {
    expect(
      resolveSupabaseServiceRoleKey({
        SUPABASE_SERVICE_ROLE_KEY: "process.env.SUPABASE_SERVICE_ROLE_KEY",
      }),
    ).toBeUndefined();
  });
});
