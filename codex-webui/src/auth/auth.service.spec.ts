import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthService } from './auth.service';

describe('AuthService JWT revocation', () => {
  let home: string;
  let config: ConfigService;
  let jwt: JwtService;
  let auth: AuthService;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'codex-auth-revocation-'));
    config = {
      getOrThrow: vi.fn(() => 'test-api-key'),
      get: vi.fn((key: string) => (key === 'CODEX_HOME' ? home : undefined)),
    } as unknown as ConfigService;
    jwt = new JwtService({});
    auth = new AuthService(config, jwt);
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it('revokes a copied session immediately and keeps it revoked after restart', async () => {
    const { accessToken } = await auth.signJwt();
    await expect(auth.verifyJwt(accessToken)).resolves.toBe(true);

    await auth.revokeJwt(accessToken);

    await expect(auth.verifyJwt(accessToken)).resolves.toBe(false);
    const restartedAuth = new AuthService(config, jwt);
    await expect(restartedAuth.verifyJwt(accessToken)).resolves.toBe(false);
  });

  it('does not revoke a separate active session', async () => {
    const first = await auth.signJwt();
    const second = await auth.signJwt();

    await auth.revokeJwt(first.accessToken);

    await expect(auth.verifyJwt(first.accessToken)).resolves.toBe(false);
    await expect(auth.verifyJwt(second.accessToken)).resolves.toBe(true);
  });
});