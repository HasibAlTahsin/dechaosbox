import { Module } from '@nestjs/common';
import { FusionModule } from '../fusion/fusion.module';   // provides PrometheusClient
import { GroundingService } from './grounding.service';

@Module({
  imports: [FusionModule],                  // PrometheusClient comes from FusionModule
  providers: [GroundingService],
  exports: [GroundingService],
})
export class GroundingModule {}
