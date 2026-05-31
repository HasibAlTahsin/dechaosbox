import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CircuitBreakerService } from './common/circuit-breaker/circuit-breaker.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly cb: CircuitBreakerService) {}

  @Get()
  @ApiOperation({ summary: 'Liveness probe' })
  check() {
    return {
      status: 'ok',
      service: 'dechaosbox-api-gateway',
      version: process.env.npm_package_version || '1.0.0',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe' })
  ready() {
    return {
      status: 'ready',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('circuit-breakers')
  @ApiOperation({ summary: 'Circuit breaker status' })
  circuitBreakers() {
    return {
      status: 'ok',
      breakers: this.cb.getAllStatus(),
      timestamp: new Date().toISOString(),
    };
  }
}
