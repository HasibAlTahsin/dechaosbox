import { Module } from '@nestjs/common';
import { PrometheusModule, makeCounterProvider } from '@willsoto/nestjs-prometheus';
import { MetricsController } from './metrics.controller';

const httpRequestsCounter = makeCounterProvider({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status'],
});

@Module({
  imports: [
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: { enabled: true },
      global: true,
    }),
  ],
  controllers: [MetricsController],
  providers: [httpRequestsCounter],
  exports: [PrometheusModule, httpRequestsCounter],
})
export class MetricsModule {}
