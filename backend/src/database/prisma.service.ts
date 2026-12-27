import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '@/config';
import { Pool } from 'pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;
  private readonly RETRYABLE_CODES = new Set(['ETIMEDOUT', 'ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED', 'ENETUNREACH', 'EPIPE', 'P1001', 'P1002', 'P1008', 'P1017']);

  constructor() {
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: false,
      maxUses: 7500,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    pool.on('error', (err) => {
      this.logger.error(`Unexpected pool error: ${err.message}`);
      if (this.isRetryable(err)) {
        this.logger.warn('Pool error is retryable — broken connections will be replaced on next request');
      }
    });

    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit() {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await this.$connect();
        this.logger.log('Database connected');
        return;
      } catch (err) {
        this.logger.error(
          `Database connection failed (attempt ${attempt}/3): ${(err as Error).message}`,
        );
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
    }
    throw new Error('Database connection failed after 3 attempts');
  }

  async onModuleDestroy() {
    await this.$disconnect();
    await this.pool.end();
  }

  private async sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isRetryable(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      typeof (err as any).code === 'string' &&
      this.RETRYABLE_CODES.has((err as any).code)
    );
  }

  async $retryOnTimeout<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        if (this.isRetryable(err) && attempt < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 4000);
          this.logger.warn(
            `Query failed (attempt ${attempt}/${maxRetries}) with code ${(err as any).code}, retrying in ${delay}ms`,
          );
          await this.sleep(delay);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Unreachable');
  }

  async $healthCheck() {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
