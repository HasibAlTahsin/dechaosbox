import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AnomalyDetectorService, Anomaly } from '../detector/anomaly-detector.service';
import { K8sService } from './k8s.service';
import { MemoryService } from '../memory/memory.service';

@Injectable()
export class HealerService {
  private readonly logger = new Logger(HealerService.name);
  private readonly SERVICES = [
    'api-gateway',
    'auth-service',
    'project-service',
    'deploy-service',
    'worker-service',
  ];
  // Safety: cooldown — একই service বারবার heal না করা
  private lastHeal = new Map<string, number>();
  private lastRollback = new Map<string, number>();
  private lastScaleDown = new Map<string, number>();
  // healthy streak — কতবার পরপর স্বাভাবিক দেখা গেছে (scale down সিদ্ধান্তে)
  private healthyStreak = new Map<string, number>();
  private readonly COOLDOWN_MS = 120000; // 2 min (scale up)
  private readonly SCALE_DOWN_COOLDOWN_MS = 300000; // 5 min (scale down — ধীর, নিরাপদ)
  private readonly MAX_REPLICAS = 6;
  private readonly ROLLBACK_COOLDOWN_MS = 600000; // 10 min
  private readonly MIN_REPLICAS = 2;
  private readonly HEALTHY_STREAK_NEEDED = 4; // 4 × 30s = 2 min স্বাভাবিক থাকলে scale down

  constructor(
    private readonly detector: AnomalyDetectorService,
    private readonly k8s: K8sService,
    private readonly memory: MemoryService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async checkAllServices() {
    this.logger.log('🔍 Scanning all services for anomalies...');
    for (const service of this.SERVICES) {
      const anomaly = await this.detector.detect(service);
      if (anomaly) {
        this.healthyStreak.set(service, 0); // anomaly → streak reset
        await this.handleAnomaly(anomaly);
      } else {
        // স্বাভাবিক — healthy streak বাড়াও, scale down বিবেচনা করো
        const streak = (this.healthyStreak.get(service) || 0) + 1;
        this.healthyStreak.set(service, streak);
        await this.considerScaleDown(service, streak);
      }
    }
  }

  private async handleAnomaly(anomaly: Anomaly) {
    this.logger.warn(
      `🚨 Anomaly: ${anomaly.service} [${anomaly.severity}] errorRate=${(anomaly.errorRate * 100).toFixed(1)}% confidence=${anomaly.confidence.toFixed(2)}`,
    );
    const last = this.lastHeal.get(anomaly.service) || 0;
    if (Date.now() - last < this.COOLDOWN_MS) {
      this.logger.log(`⏳ Cooldown active for ${anomaly.service}, skipping heal`);
      return;
    }
    if (process.env.AI_HUMAN_APPROVAL === 'true' && anomaly.severity !== 'CRITICAL') {
      this.logger.log('⏸  Waiting for human approval (non-critical)');
      return;
    }
    await this.scaleUp(anomaly.service);
    this.lastHeal.set(anomaly.service, Date.now());
  }

  private async scaleUp(service: string) {
    const current = await this.k8s.getReplicas(service);
    if (current === 0) {
      this.logger.warn(`⚠️  ${service} not found in k8s, skipping scale`);
      return;
    }
    if (current >= this.MAX_REPLICAS) {
      this.logger.warn(`⛔ ${service} at max (${current}) but still unhealthy → escalating to rollback`);
      await this.escalateToRollback(service);
      return;
    }
    const target = Math.min(current + 1, this.MAX_REPLICAS);
    this.logger.log(`📈 Auto-healing: scaling ${service} ${current} → ${target}`);
    const ok = await this.k8s.scaleDeployment(service, target);
    await this.memory.record(`${service}:scale_up`, 'scale_up', ok);
  }

  // Scale DOWN — দীর্ঘ সময় স্বাভাবিক থাকলে, ধীরে replica কমাও
  // Escalation: scale করেও কাজ হয়নি -> rollout restart (fresh pods, last resort)
  private async escalateToRollback(service: string) {
    const lastRb = this.lastRollback.get(service) || 0;
    if (Date.now() - lastRb < this.ROLLBACK_COOLDOWN_MS) {
      this.logger.log(`Rollback cooldown active for ${service}, skipping`);
      return;
    }
    this.logger.warn(`AI Recovery: rolling restart ${service} (scale exhausted)`);
    const ok = await this.k8s.rolloutRestart(service);
    if (ok) this.lastRollback.set(service, Date.now());
  }

  private async considerScaleDown(service: string, streak: number) {
    // যথেষ্ট সময় স্বাভাবিক না থাকলে কিছু করো না
    if (streak < this.HEALTHY_STREAK_NEEDED) return;

    // scale down cooldown (flapping এড়াতে)
    const lastDown = this.lastScaleDown.get(service) || 0;
    if (Date.now() - lastDown < this.SCALE_DOWN_COOLDOWN_MS) return;

    // সাম্প্রতিক scale up-এর পর খুব দ্রুত নামিও না
    const lastUp = this.lastHeal.get(service) || 0;
    if (Date.now() - lastUp < this.SCALE_DOWN_COOLDOWN_MS) return;

    const current = await this.k8s.getReplicas(service);
    if (current <= this.MIN_REPLICAS) return; // ইতিমধ্যে min-এ

    const target = Math.max(current - 1, this.MIN_REPLICAS);
    this.logger.log(`📉 Scale-down: ${service} stable for a while, scaling ${current} → ${target}`);
    await this.k8s.scaleDeployment(service, target);
    this.lastScaleDown.set(service, Date.now());
    this.healthyStreak.set(service, 0); // reset (একবারে এক ধাপ)
  }
}
