import { Module } from '@nestjs/common';
import { ThetaService } from './theta.service';
import { PrismaService } from '../prisma/prisma.service';

@Module({
  providers: [ThetaService, PrismaService],
  exports: [ThetaService],
})
export class SafetyModule {}
