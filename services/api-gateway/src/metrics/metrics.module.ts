import { Module } from '@nestjs/common';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { MetricsController } from './metrics.controller';

@Module({
  imports: [
    PrometheusModule.register({
      path: '/metrics',
      defaultMetrics: { enabled: true },
      global: true,
    }),
  ],
  controllers: [MetricsController],
  exports: [PrometheusModule],
})
export class MetricsModule {}
