import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import { createClient, RedisClientType } from 'redis';

@Injectable()
export class RateLimitGuard implements CanActivate, OnModuleDestroy {
  private readonly logger = new Logger(RateLimitGuard.name);
  private redis: RedisClientType;
  private ready = false;

  constructor() {
    this.redis = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
    }) as RedisClientType;

    this.redis.on('error', (err) =>
      this.logger.error('Redis error', err),
    );
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.ready) {
      await this.redis.connect();
      this.ready = true;
      this.logger.log('✅ Redis connected for rate limiting');
    }

    const req = context.switchToHttp().getRequest();

    // Fastify এ IP পাওয়ার সঠিক উপায়
    const ip =
      req.headers['x-forwarded-for'] ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';

    const url = req.routerPath || req.url;
    const key = `rate:${ip}:${url}`;

    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 60);

    // Debug log
    this.logger.debug(`Rate check: ${key} = ${count}`);

    if (count > 100) {
      this.logger.warn(`🚫 Rate limit exceeded: ${ip} → ${url} (${count})`);
      throw new HttpException(
        {
          message: 'Too many requests',
          retryAfter: 60,
          limit: 100,
          current: count,
        },
        429,
      );
    }

    return true;
  }

  async onModuleDestroy() {
    if (this.ready) await this.redis.disconnect();
  }
}
