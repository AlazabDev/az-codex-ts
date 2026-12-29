import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from './supabase.module';

@Injectable()
export class SupabaseService {
  private readonly url: string;

  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly client: SupabaseClient,
    configService: ConfigService,
  ) {
    this.url = configService.getOrThrow<string>('SUPABASE_URL');
  }

  getClient(): SupabaseClient {
    return this.client;
  }

  getUrl(): string {
    return this.url;
  }

  async healthCheck(): Promise<{ ok: boolean; url: string; message: string }> {
    try {
      const { error } = await this.client.auth.getSession();
      if (error) {
        return {
          ok: false,
          url: this.url,
          message: error.message,
        };
      }

      return {
        ok: true,
        url: this.url,
        message: 'Supabase backend connection is healthy.',
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown Supabase error';
      return {
        ok: false,
        url: this.url,
        message,
      };
    }
  }
}
