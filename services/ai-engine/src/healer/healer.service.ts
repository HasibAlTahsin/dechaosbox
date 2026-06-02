import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AnomalyDetectorService, Anomaly } from '../detector/anomaly-detector.service';
import { K8sService } from './k8s.service';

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
  private readonly COOLDOWN_MS = 120000; // 2 min
  private readonly MAX_REPLICAS = 6;

  constructor(
    private readonly detector: AnomalyDetectorService,
    private readonly k8s: K8sService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async checkAllServices() {
    this.logger.log('🔍 Scanning all services for anomalies...');
    for (const service of this.SERVICES) {
      const anomaly = await this.detector.detect(service);
      if (anomaly) await this.handleAnomaly(anomaly);
    }
  }

  private async handleAnomaly(anomaly: Anomaly) {
    this.logger.warn(
      `🚨 Anomaly: ${anomaly.service} [${anomaly.severity}] errorRate=${(anomaly.errorRate * 100).toFixed(1)}% confidence=${anomaly.confidence.toFixed(2)}`,
    );

    // Safety 1: cooldown check
    const last = this.lastHeal.get(anomaly.service) || 0;
    if (Date.now() - last < this.COOLDOWN_MS) {
      this.logger.log(`⏳ Cooldown active for ${anomaly.service}, skipping heal`);
      return;
    }

    // Safety 2: human approval gate (non-critical)
    if (process.env.AI_HUMAN_APPROVAL === 'true' && anomaly.severity !== 'CRITICAL') {
      this.logger.log('⏸  Waiting for human approval (non-critical)');
      return;
    }

    // Action: scale up (real k8s)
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
      this.logger.warn(`⛔ ${service} already at max (${current}), not scaling`);
      return;
    }
    const target = Math.min(current + 1, this.MAX_REPLICAS);
    this.logger.log(`📈 Auto-healing: scaling ${service} ${current} → ${target}`);
    await this.k8s.scaleDeployment(service, target);
  }
}
