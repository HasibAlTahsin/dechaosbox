import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { randomUUID } from 'crypto';

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);
  constructor(private readonly prisma: PrismaService) {}

  async record(pattern: string, resolution: string, success: boolean) {
    try {
      const existing = await (this.prisma as any).aIMemory.findFirst({
        where: { pattern, resolution },
      });
      if (existing) {
        const newCount = existing.usageCount + 1;
        const newRate =
          (existing.successRate * existing.usageCount + (success ? 1 : 0)) / newCount;
        await (this.prisma as any).aIMemory.update({
          where: { id: existing.id },
          data: { usageCount: newCount, successRate: newRate, updatedAt: new Date() },
        });
        this.logger.log(`Memory updated: ${pattern} -> ${resolution} (${(newRate * 100).toFixed(0)}%, ${newCount}x)`);
      } else {
        await (this.prisma as any).aIMemory.create({
          data: {
            id: randomUUID(),
            pattern,
            resolution,
            successRate: success ? 1 : 0,
            usageCount: 1,
            updatedAt: new Date(),
          },
        });
        this.logger.log(`Memory learned: ${pattern} -> ${resolution} (new)`);
      }
    } catch (e: any) {
      this.logger.error(`Memory record failed: ${e?.message || e}`);
    }
  }

  async recall(pattern: string): Promise<string | null> {
    try {
      const best = await (this.prisma as any).aIMemory.findFirst({
        where: { pattern },
        orderBy: [{ successRate: 'desc' }, { usageCount: 'desc' }],
      });
      if (best && best.successRate > 0.5) {
        this.logger.log(`Recall: ${pattern} -> ${best.resolution} (${(best.successRate * 100).toFixed(0)}%, ${best.usageCount}x)`);
        return best.resolution;
      }
      return null;
    } catch (e: any) {
      this.logger.error(`Memory recall failed: ${e?.message || e}`);
      return null;
    }
  }
}
