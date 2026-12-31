const PRIMARY_ORIGIN = 'https://az-codex.lovable.app';
const TRUSTED_PUBLIC_ORIGINS = new Map([
  ['az-codex.lovable.app', PRIMARY_ORIGIN],
  ['id-preview--11e39fb3-f29a-4fb0-a702-4542dc2765c7.lovable.app', 'https://id-preview--11e39fb3-f29a-4fb0-a702-4542dc2765c7.lovable.app'],
]);

function localOrigin(url: URL): string | null {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    ? url.origin
    : null;
}

function trustedOrigin(host: string): string | null {
  try {
    const url = new URL(`https://${host}`);
    if (url.port || url.username || url.password) return null;
    return TRUSTED_PUBLIC_ORIGINS.get(url.hostname) ?? null;
  } catch {
    return null;
  }
}

/** Builds the callback from a known deployment origin, never an arbitrary forwarded host. */
export function githubOauthReturnUrl(requestUrl: string, forwardedHost: string | null): string {
  let baseOrigin = PRIMARY_ORIGIN;
  try {
    const request = new URL(requestUrl);
    const local = localOrigin(request);
    if (local) {
      baseOrigin = local;
      if (forwardedHost && !forwardedHost.includes(',')) {
        baseOrigin = trustedOrigin(forwardedHost.trim()) ?? local;
      }
    } else {
      baseOrigin = TRUSTED_PUBLIC_ORIGINS.get(request.hostname) ?? PRIMARY_ORIGIN;
    }
  } catch {
    baseOrigin = PRIMARY_ORIGIN;
  }
  return new URL('/oauth/github/return', baseOrigin).toString();
}