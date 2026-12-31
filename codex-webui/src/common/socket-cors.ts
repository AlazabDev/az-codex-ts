export function isSocketOriginAllowed(
  origin: string | undefined,
  configuredOrigins: string,
): boolean {
  if (!origin) return true;
  return configuredOrigins
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .includes(origin);
}

export function socketCorsOrigin(
  origin: string | undefined,
  callback: (error: Error | null, allowed?: boolean) => void,
): void {
  callback(
    null,
    isSocketOriginAllowed(
      origin,
      process.env['CODEX_WEBUI_CORS_ALLOWED_ORIGINS'] ?? '',
    ),
  );
}