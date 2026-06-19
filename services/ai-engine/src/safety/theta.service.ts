import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ThetaService {
  private readonly logger = new Logger(ThetaService.name);
  private readonly THETA_MIN = parseFloat(process.env.THETA_MIN ?? '0.15');
  private readonly THETA_MAX = parseFloat(process.env.THETA_MAX ?? '0.50');
  private readonly THETA_STEP = parseFloat(process.env.THETA_STEP ?? '0.05');
  private readonly FPR_TARGET = parseFloat(process.env.FPR_TARGET ?? '0.05'); // 5%
  private readonly MIN_SAMPLES = parseInt(process.env.THETA_MIN_SAMPLES ?? '20', 10);

  constructor(private readonly prisma: PrismaService) {}

  /** Read current θ (default THETA_INIT=0.30 on first run). */
  async current(): Promise<number> {
    const row = await this.prisma.aiLearningState
      .findUnique({ where: { key: 'theta' } }).catch(() => null);
    const v = (row?.value as any)?.theta;
    return typeof v === 'number' ? v : parseFloat(process.env.THETA_INIT ?? '0.30');
  }

  private async set(theta: number): Promise<number> {
    const clamped = Math.max(this.THETA_MIN, Math.min(this.THETA_MAX, theta));
    await this.prisma.aiLearningState.upsert({
      where: { key: 'theta' },
      create: { key: 'theta', value: { theta: clamped } as any },
      update: { value: { theta: clamped } as any },
    });
    return clamped;
  }

  /** Compute rolling-30d FPR from audit log of auto-executed actions. */
  async rollingFpr(): Promise<{ fpr: number; tp: number; fp: number }> {
    const since = new Date(Date.now() - 30 * 24 * 3600_000);
    const rows = await this.prisma.auditLog.findMany({
      where: { action: 'AUTO_REMEDIATION', createdAt: { gte: since } },
      select: { metadata: true },
    }).catch(() => [] as Array<{ metadata: any }>);
    let tp = 0, fp = 0;
    for (const r of rows) {
      const ok = (r.metadata as any)?.success;
      if (ok === true) tp++;
      else if (ok === false) fp++;
    }
    const total = tp + fp;
    return { fpr: total === 0 ? 0 : fp / total, tp, fp };
  }

  // Every Monday 03:00 — but only runs if THETA_ADAPT_ENABLED=true (frozen for main experiment)
  @Cron('0 3 * * 1')
  async adapt(): Promise<void> {
    // Kill switch: θ is FROZEN during the controlled 1,080-run experiment.
    // Only the dedicated longitudinal θ study sets THETA_ADAPT_ENABLED=true.
    if (process.env.THETA_ADAPT_ENABLED !== 'true') return;

    const { fpr, tp, fp } = await this.rollingFpr();
    const total = tp + fp;
    const theta = await this.current();

    if (total < this.MIN_SAMPLES) {
      this.logger.log(`θ unchanged (${theta}): only ${total} samples (<${this.MIN_SAMPLES})`);
      return;
    }

    let next = theta;
    if (fpr < this.FPR_TARGET) next = theta + this.THETA_STEP;      // earned more autonomy
    else if (fpr > this.FPR_TARGET) next = theta - this.THETA_STEP; // pull back

    const applied = await this.set(next);
    this.logger.log(`θ adapt: FPR=${(fpr * 100).toFixed(1)}% (tp=${tp},fp=${fp}) → θ ${theta} → ${applied}`);
  }
}
