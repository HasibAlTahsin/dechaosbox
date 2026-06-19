import { Module } from '@nestjs/common';
import { PrometheusClient } from './prometheus.client';
import { LokiClient } from './loki.client';
import { TempoClient } from './tempo.client';
import { EvidenceFusionService } from './evidence-fusion.service';

@Module({
  providers: [PrometheusClient, LokiClient, TempoClient, EvidenceFusionService],
  exports: [EvidenceFusionService, PrometheusClient],   // PrometheusClient reused by grounding
})
export class FusionModule {}
