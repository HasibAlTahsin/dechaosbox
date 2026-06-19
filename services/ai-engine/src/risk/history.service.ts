import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HistoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** H ∈ [0,1]: historical success rate of (service:action). Default 0.8 if unseen. */
  async successRate(service: string, action: string): Promise<number> {
    const pattern = `${service}:${action.toLowerCase()}`;
    const row = await this.prisma.aIMemory.findFirst({ where: { pattern } }).catch(() => null);
    if (!row || row.usageCount === 0) return 0.8;
    return Math.max(0, Math.min(1, row.successRate));
  }
}
