import { describe, expect, it, vi } from 'vitest';
import { isSocketOriginAllowed, socketCorsOrigin } from './socket-cors';

describe('WebSocket CORS allowlist', () => {
  it('allows originless clients for token authentication and blocks unlisted browser origins', () => {
    expect(isSocketOriginAllowed(undefined, '')).toBe(true);
    expect(isSocketOriginAllowed('https://unlisted.example', '')).toBe(false);
  });

  it('allows only exact origins listed in the server configuration', () => {
    expect(isSocketOriginAllowed('https://console.example', 'https://console.example, https://admin.example')).toBe(true);
    expect(isSocketOriginAllowed('https://console.example.attacker', 'https://console.example')).toBe(false);
  });

  it('reads the allowlist from server configuration at request time', () => {
    const callback = vi.fn();
    vi.stubEnv('CODEX_WEBUI_CORS_ALLOWED_ORIGINS', 'https://console.example');
    socketCorsOrigin('https://console.example', callback);
    expect(callback).toHaveBeenCalledWith(null, true);
    vi.unstubAllEnvs();
  });
});