/**
 * Central authentication service for WebUI API key fallback and JWT sessions.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const JWT_SUBJECT = 'webui';
const JWT_TTL_SECONDS = 24 * 60 * 60;
const JWT_SECRET_CONTEXT = 'codex-webui-jwt';

export type AuthType = 'jwt' | 'apiKey';

export interface AuthResult {
  ok: boolean;
  authType?: AuthType;
  reason?: string;
}

interface WebUiJwtPayload {
  sub: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

interface RevocationStore {
  revokedBefore: number;
  tokens: Array<{ jti: string; exp: number }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly apiKey: string;
  private readonly jwtSecret: string;
  private readonly revocationsPath: string;
  private readonly revokedTokens = new Map<string, number>();
  private revokedBefore = 0;
  private revocationsLoaded: Promise<void> | null = null;
  private revocationWrites: Promise<void> = Promise.resolve();

  constructor(
    configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    this.apiKey = configService.getOrThrow<string>('WEBUI_API_KEY');
    this.jwtSecret = this.deriveJwtSecret(this.apiKey);
    const codexHome = configService.get<string>('CODEX_HOME')?.trim();
    this.revocationsPath = join(
      resolve(codexHome || join(homedir(), '.codex')),
      'webui-auth-revocations.json',
    );
  }

  /** Validates a raw API key using a timing-safe comparison. */
  validateApiKey(candidate: unknown): boolean {
    if (typeof candidate !== 'string' || !candidate) return false;
    return this.timingSafeCompare(candidate, this.apiKey);
  }

  /** Signs a short-lived JWT for the single-user WebUI session. */
  async signJwt(): Promise<{ accessToken: string; expiresIn: number }> {
    const accessToken = await this.jwtService.signAsync(
      { sub: JWT_SUBJECT, jti: randomUUID() },
      {
        secret: this.jwtSecret,
        algorithm: 'HS256',
        expiresIn: JWT_TTL_SECONDS,
      },
    );

    return { accessToken, expiresIn: JWT_TTL_SECONDS };
  }

  /** Verifies a JWT and ensures it was issued for this WebUI deployment. */
  async verifyJwt(token: string): Promise<boolean> {
    try {
      const payload = await this.jwtService.verifyAsync<WebUiJwtPayload>(
        token,
        {
          secret: this.jwtSecret,
          algorithms: ['HS256'],
        },
      );
      if (payload.sub !== JWT_SUBJECT) return false;
      await this.loadRevocations();
      const now = Math.floor(Date.now() / 1000);
      if (payload.jti && (this.revokedTokens.get(payload.jti) ?? 0) > now)
        return false;
      if (
        !payload.jti &&
        typeof payload.iat === 'number' &&
        payload.iat <= this.revokedBefore
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  /** Revokes the signed-in session and persists that decision across restarts. */
  async revokeJwt(token: string): Promise<void> {
    if (!this.looksLikeJwt(token)) return;
    let payload: WebUiJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<WebUiJwtPayload>(token, {
        secret: this.jwtSecret,
        algorithms: ['HS256'],
      });
    } catch {
      return;
    }
    if (payload.sub !== JWT_SUBJECT) return;

    await this.loadRevocations();
    const now = Math.floor(Date.now() / 1000);
    if (payload.jti) {
      this.revokedTokens.set(payload.jti, payload.exp ?? now + JWT_TTL_SECONDS);
    } else if (typeof payload.iat === 'number') {
      // Revoke pre-deployment tokens that did not yet carry a session id.
      this.revokedBefore = Math.max(this.revokedBefore, now);
    } else {
      return;
    }
    await this.persistRevocations();
  }

  /**
   * Authenticates a bearer token. JWT is preferred; raw API key remains as a
   * machine-to-machine fallback for health checks and local tooling.
   */
  async authenticateToken(
    token: string | null | undefined,
    requestId?: string,
  ): Promise<AuthResult> {
    if (!token) return { ok: false, reason: 'missingToken' };

    if (await this.verifyJwt(token)) {
      return { ok: true, authType: 'jwt' };
    }

    if (this.looksLikeJwt(token)) {
      this.logger.warn({ authType: 'jwt', reason: 'verifyFailed', requestId });
    }

    if (this.validateApiKey(token)) {
      this.logger.log({
        authType: 'apiKey',
        reason: 'fallbackAccepted',
        requestId,
      });
      return { ok: true, authType: 'apiKey' };
    }

    return { ok: false, reason: 'invalidToken' };
  }

  /** Emits a sanitized authentication event for audit trails. */
  logAuthEvent(
    level: 'log' | 'warn',
    fields: {
      authType: AuthType | 'apiKeyLogin';
      reason: string;
      requestId?: string;
    },
  ): void {
    this.logger[level](fields);
  }

  private deriveJwtSecret(apiKey: string): string {
    return createHmac('sha256', apiKey)
      .update(JWT_SECRET_CONTEXT)
      .digest('hex');
  }

  private loadRevocations(): Promise<void> {
    this.revocationsLoaded ??= this.readRevocations();
    return this.revocationsLoaded;
  }

  private async readRevocations(): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(this.revocationsPath, 'utf8'));
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return;
      }
      this.logger.error('Session revocation store could not be read');
      throw new Error('Session revocation store is unavailable');
    }

    if (
      !isRecord(parsed) ||
      typeof parsed['revokedBefore'] !== 'number' ||
      !Number.isFinite(parsed['revokedBefore']) ||
      !Array.isArray(parsed['tokens'])
    ) {
      this.logger.error('Session revocation store has an invalid format');
      throw new Error('Session revocation store is unavailable');
    }

    this.revokedBefore = parsed['revokedBefore'];
    for (const entry of parsed['tokens']) {
      if (
        isRecord(entry) &&
        typeof entry['jti'] === 'string' &&
        typeof entry['exp'] === 'number' &&
        Number.isFinite(entry['exp'])
      ) {
        this.revokedTokens.set(entry['jti'], entry['exp']);
      }
    }
  }

  private persistRevocations(): Promise<void> {
    const write = this.revocationWrites.then(async () => {
      const now = Math.floor(Date.now() / 1000);
      for (const [jti, exp] of this.revokedTokens) {
        if (exp <= now) this.revokedTokens.delete(jti);
      }
      const store: RevocationStore = {
        revokedBefore: this.revokedBefore,
        tokens: [...this.revokedTokens].map(([jti, exp]) => ({ jti, exp })),
      };
      await mkdir(dirname(this.revocationsPath), { recursive: true, mode: 0o700 });
      const temporaryPath = `${this.revocationsPath}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporaryPath, JSON.stringify(store), {
          encoding: 'utf8',
          flag: 'wx',
          mode: 0o600,
        });
        await rename(temporaryPath, this.revocationsPath);
      } finally {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
      }
    });
    this.revocationWrites = write.then(
      () => undefined,
      () => undefined,
    );
    return write;
  }

  private timingSafeCompare(candidate: string, expected: string): boolean {
    const candidateBuffer = Buffer.from(candidate);
    const expectedBuffer = Buffer.from(expected);
    if (candidateBuffer.length !== expectedBuffer.length) return false;
    return timingSafeEqual(candidateBuffer, expectedBuffer);
  }

  private looksLikeJwt(token: string): boolean {
    return token.split('.').length === 3;
  }
}
