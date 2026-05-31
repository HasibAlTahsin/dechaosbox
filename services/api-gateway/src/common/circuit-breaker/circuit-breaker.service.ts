import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CircuitBreaker = require('opossum');

@Injectable()
export class CircuitBreakerService implements OnModuleDestroy {
  private readonly logger = new Logger(CircuitBreakerService.name);
  private breakers = new Map<string, any>();

  getBreaker(
    name: string,
    fn: (...args: any[]) => Promise<any>,
    options?: any,
  ): any {
    if (!this.breakers.has(name)) {
      const breaker = new CircuitBreaker(fn, {
        timeout: 5000,
        errorThresholdPercentage: 50,
        resetTimeout: 30000,
        name,
        ...options,
      });

      breaker.on('open', () =>
        this.logger.warn(`🔴 CIRCUIT OPEN: ${name} — requests blocked`),
      );
      breaker.on('halfOpen', () =>
        this.logger.log(`🟡 CIRCUIT HALF-OPEN: ${name} — testing...`),
      );
      breaker.on('close', () =>
        this.logger.log(`🟢 CIRCUIT CLOSED: ${name} — back to normal`),
      );
      breaker.on('fallback', (result: any) =>
        this.logger.warn(`⚡ FALLBACK: ${name} → ${JSON.stringify(result)}`),
      );
      breaker.on('timeout', () =>
        this.logger.error(`⏱️ TIMEOUT: ${name}`),
      );
      breaker.on('reject', () =>
        this.logger.warn(`🚫 REJECTED: ${name} — circuit is open`),
      );

      this.breakers.set(name, breaker);
      this.logger.log(`✅ Circuit breaker created: ${name}`);
    }

    return this.breakers.get(name)!;
  }

  getStatus(name: string) {
    const breaker = this.breakers.get(name);
    if (!breaker) return null;
    return {
      name,
      state: breaker.opened ? 'open' : breaker.halfOpen ? 'half-open' : 'closed',
      stats: breaker.stats,
    };
  }

  getAllStatus() {
    const status: any[] = [];
    this.breakers.forEach((_breaker, name) => {
      status.push(this.getStatus(name));
    });
    return status;
  }

  onModuleDestroy() {
    this.breakers.forEach((breaker) => breaker.shutdown());
    this.breakers.clear();
  }
}
