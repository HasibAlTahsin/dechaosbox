import { Module } from '@nestjs/common';
import { DependencyGraph } from './dependency-graph';
import { HistoryService } from './history.service';
import { RiskService } from './risk.service';
import { PrismaService } from '../prisma/prisma.service';

@Module({
  providers: [DependencyGraph, HistoryService, RiskService, PrismaService],
  exports: [RiskService, DependencyGraph],
})
export class RiskModule {}
