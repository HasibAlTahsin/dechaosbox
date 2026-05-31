import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { HealthController } from './health.controller';
import { CircuitBreakerModule } from './common/circuit-breaker/circuit-breaker.module';
import { RateLimitGuard } from './common/guards/rate-limit.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CircuitBreakerModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global Rate Limit — সব route এ apply হবে
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
  ],
})
export class AppModule {}
