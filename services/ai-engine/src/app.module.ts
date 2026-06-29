import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnomalyDetectorService } from './detector/anomaly-detector.service';
import { HealerService } from './healer/healer.service';
import { K8sService } from './healer/k8s.service';
import { PrismaService } from './prisma/prisma.service';
import { MemoryService } from './memory/memory.service';
import { FusionModule } from './fusion/fusion.module';
import { RcaModule } from './rca/rca.module';
import { RiskModule } from './risk/risk.module';
import { GroundingModule } from './grounding/grounding.module';
import { SafetyModule } from './safety/safety.module';
import { RemediationOrchestrator } from './safety/remediation.orchestrator';
import { ExperimentController } from './safety/experiment.controller';
import { RuleBasedRemediation } from './safety/baseline-rulebased';
import { MicroRcaRemediation } from './safety/baseline-microrca';
import { PureLlmRemediation } from './safety/baseline-purellm';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    FusionModule,
    RcaModule,
    RiskModule,
    GroundingModule,
    SafetyModule,
  ],
  controllers: [AppController, ExperimentController],
  providers: [AppService, AnomalyDetectorService, HealerService, K8sService, PrismaService, MemoryService, RemediationOrchestrator, RuleBasedRemediation,
    MicroRcaRemediation, PureLlmRemediation],
})
export class AppModule {}
