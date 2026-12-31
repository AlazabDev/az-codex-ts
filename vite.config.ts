// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, type Plugin } from "vite";
import {
  resolveSupabaseEnv,
  resolveSupabaseServiceRoleKey,
} from "./src/integrations/supabase/env";

const envMode =
  process.env["NODE_ENV"] === "production"
    ? "production"
    : process.env["NODE_ENV"] === "test"
      ? "test"
      : "development";

// Public Supabase credentials are resolved on the config side and injected so
// the browser never receives an unresolved "process.env.X" alias string.
const resolvedEnv = {
  ...loadEnv(envMode, process.cwd(), ""),
  ...process.env,
};
const supabaseEnv = resolveSupabaseEnv(resolvedEnv);

// SSR code reads secrets from process.env, which Vite does not populate from
// .env files. Assign only on the Node side so the browser bundle never sees it.
if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
  const serviceRoleKey = resolveSupabaseServiceRoleKey(resolvedEnv);
  if (serviceRoleKey) process.env["SUPABASE_SERVICE_ROLE_KEY"] = serviceRoleKey;
}

// Server-only AI credentials read from `.env*` during local development. They
// are assigned to the Node process, never injected into the browser bundle.
for (const key of ["DEEPSEEK_API_KEY", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"] as const) {
  if (!process.env[key]) {
    const value = resolvedEnv[key]?.trim();
    if (value) process.env[key] = value;
  }
}

const SUPABASE_ENV_MODULE = "/src/integrations/supabase/env.ts";

const supabasePublicEnvPlugin: Plugin = {
  name: "supabase-public-env",
  enforce: "pre",
  transform(code, id) {
    if (!id.replace(/\\/g, "/").endsWith(SUPABASE_ENV_MODULE)) return null;
    const serialized = JSON.stringify(JSON.stringify(supabaseEnv));
    const withoutDeclaration = code.replace(/^declare const __SUPABASE_PUBLIC_ENV__.*$/m, "");
    return {
      code: withoutDeclaration.replaceAll("__SUPABASE_PUBLIC_ENV__", () => serialized),
      map: null,
    };
  },
};

export default defineConfig({
  vite: {
    plugins: [supabasePublicEnvPlugin],
    define: {
      __SUPABASE_PUBLIC_ENV__: JSON.stringify(JSON.stringify(supabaseEnv)),
    },
    server: {
      allowedHosts: [
        "workspace-e63n62kj-6ee2ac01940bb1c1.v0.build",
        "sb-2wb6c41opphm.vercel.run",
        ".v0.build",
      ],
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
