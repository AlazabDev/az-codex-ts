import { describe, expect, it } from 'vitest';
import { githubOauthReturnUrl } from '@/lib/github-oauth-url';

describe('GitHub OAuth callback origin', () => {
  it('accepts the known Lovable preview host forwarded by the local preview proxy', () => {
    expect(githubOauthReturnUrl(
      'http://localhost:8080/lib/github',
      'id-preview--11e39fb3-f29a-4fb0-a702-4542dc2765c7.lovable.app',
    )).toBe('https://id-preview--11e39fb3-f29a-4fb0-a702-4542dc2765c7.lovable.app/oauth/github/return');
  });

  it('ignores arbitrary or comma-injected forwarded hosts', () => {
    expect(githubOauthReturnUrl('http://localhost:8080/lib/github', 'attacker.example'))
      .toBe('http://localhost:8080/oauth/github/return');
    expect(githubOauthReturnUrl(
      'http://localhost:8080/lib/github',
      'attacker.example, az-codex.lovable.app',
    )).toBe('http://localhost:8080/oauth/github/return');
  });

  it('uses only the configured production origin for unrecognized hosts', () => {
    expect(githubOauthReturnUrl('https://attacker.example/lib/github', null))
      .toBe('https://az-codex.lovable.app/oauth/github/return');
  });
});