// Resolves Supabase credentials across the env naming schemes used by Vercel,
// Lovable Cloud, and the browser preview. A value such as
// "process.env.SUPABASE_URL_3" is treated as an alias and followed, because
// neither Vercel nor Vite expands those references automatically.

export type SupabaseEnvInput = Record<string, string | undefined>;

export type SupabaseEnv = {
  url: string | undefined;
  publishableKey: string | undefined;
  projectId: string | undefined;
};

declare const __SUPABASE_PUBLIC_ENV__: string | undefined;

const ENV_ALIAS = /^(?:process\.env\.|\$\{)([A-Za-z_][A-Za-z0-9_]*)\}?$/;

const CREDENTIAL_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'],
  ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'],
  ['SUPABASE_URL_3', 'SUPABASE_PUBLISHABLE_KEY_3'],
  ['SUPABASE_URL_2', 'SUPABASE_PUBLISHABLE_KEY_2'],
  ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
  ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
];

const PROJECT_ID_KEYS = ['VITE_SUPABASE_PROJECT_ID', 'SUPABASE_PROJECT_ID', 'SUPABASE_PROJECT_ID_2'];

const SERVICE_ROLE_KEYS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY_2',
];

export function expandEnvAlias(env: SupabaseEnvInput, value: string | undefined): string | undefined {
  let current = value?.trim();
  const seen = new Set<string>();
  while (current) {
    const match = ENV_ALIAS.exec(current);
    if (!match) return current;
    const name = match[1]!;
    if (seen.has(name)) return undefined;
    seen.add(name);
    current = env[name]?.trim();
  }
  return undefined;
}

function normalizeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
  } catch {
    return undefined;
  }
  return value.replace(/\/+$/, '');
}

function firstValue(env: SupabaseEnvInput, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = expandEnvAlias(env, env[key]);
    if (value) return value;
  }
  return undefined;
}

function projectIdFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const [label] = new URL(url).hostname.split('.');
  return label || undefined;
}

export function resolveSupabaseEnv(env: SupabaseEnvInput): SupabaseEnv {
  let url: string | undefined;
  for (const [urlKey] of CREDENTIAL_KEYS) {
    url = normalizeUrl(expandEnvAlias(env, env[urlKey]));
    if (url) break;
  }

  const publishableKey = firstValue(
    env,
    CREDENTIAL_KEYS.map(([, keyKey]) => keyKey),
  );
  const projectId = firstValue(env, PROJECT_ID_KEYS) ?? projectIdFromUrl(url);
  return { url, publishableKey, projectId };
}

function processEnv(): SupabaseEnvInput {
  if (typeof process === 'undefined' || !process.env) return {};
  return process.env as SupabaseEnvInput;
}

function runtimeEnv(): SupabaseEnvInput {
  const meta = (import.meta as ImportMeta & { env?: SupabaseEnvInput }).env;
  return meta ?? {};
}

function injectedPublicEnv(): SupabaseEnv | undefined {
  if (typeof __SUPABASE_PUBLIC_ENV__ === 'undefined' || !__SUPABASE_PUBLIC_ENV__) return undefined;
  try {
    return JSON.parse(__SUPABASE_PUBLIC_ENV__) as SupabaseEnv;
  } catch {
    return undefined;
  }
}

export function getSupabaseEnv(): SupabaseEnv {
  const fromProcess = resolveSupabaseEnv(processEnv());
  const injected = injectedPublicEnv();
  const fromRuntime = resolveSupabaseEnv(runtimeEnv());

  // Prefer values visible to the current runtime, then the build-time constants
  // injected for the browser, then Vite's import.meta.env fallback.
  return {
    url: fromProcess.url ?? injected?.url ?? fromRuntime.url,
    publishableKey: fromProcess.publishableKey ?? injected?.publishableKey ?? fromRuntime.publishableKey,
    projectId: fromProcess.projectId ?? injected?.projectId ?? fromRuntime.projectId,
  };
}

export function resolveSupabaseServiceRoleKey(env: SupabaseEnvInput): string | undefined {
  return firstValue(env, SERVICE_ROLE_KEYS);
}

export function getSupabaseServiceRoleKey(): string | undefined {
  return resolveSupabaseServiceRoleKey(processEnv());
}
