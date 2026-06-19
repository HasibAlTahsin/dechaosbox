import { Injectable, Logger } from '@nestjs/common';
import { EvidenceFusionService } from '../fusion/evidence-fusion.service';
import { PrometheusClient } from '../fusion/prometheus.client';
import { K8sService } from '../healer/k8s.service';
import { MemoryService } from '../memory/memory.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemediationOutcome } from './remediation.orchestrator';
import { Anomaly } from '../detector/anomaly-detector.service';

/**
 * Baseline 1 — Rule-Based (classic Alertmanager-style AIOps).
 * Fixed thresholds → fixed action. No LLM, no risk score, no grounding.
 * Thresholds reflect common SLO practice: 5% error budget, 1000ms p95.
 */
@Injectable()
export class RuleBasedRemediation {
  private readonly logger = new Logger(RuleBasedRemediation.name);
  private readonly orgId = process.env.SYSTEM_ORG_ID ?? 'system';

  constructor(
    private readonly fusion: EvidenceFusionService,
    private readonly prom: PrometheusClient,
    private readonly k8s: K8sService,
    private readonly memory: MemoryService,
    private readonly prisma: PrismaService,
  ) {}

  async handle(anomaly: Anomaly, runId = process.env.CURRENT_RUN_ID ?? ''): Promise<RemediationOutcome> {
    const t0 = Date.now();
    const detectedAt = anomaly.timestamp ?? new Date();
    const ev = await this.fusion.build({
      service: anomaly.service, type: anomaly.type,
      severity: anomaly.severity, detectedAt,
    });

    // Fixed deterministic rules (classic Alertmanager runbook):
    //   error rate > 5%  → rollout restart
    //   p95 > 1000ms     → scale up
    //   memory > 90%     → rollout restart
    //   else             → no action
    let action = 'NO_ACTION';
    if (ev.metrics.errorRate > 0.05) action = 'ROLLOUT_RESTART';
    else if (ev.metrics.p95LatencyMs > 1000) action = 'SCALE_UP';
    else if (ev.metrics.memoryUsage > 0.90) action = 'ROLLOUT_RESTART';

    const decisionLatencyMs = Date.now() - t0;
    const autoExecuted = action !== 'NO_ACTION';
    let success: boolean | undefined;
    let mttrSeconds: number | undefined;

    if (autoExecuted) {
      const ok = await this.exec(anomaly.service, action);
      success = ok && await this.recovered(anomaly.service);
      mttrSeconds = (Date.now() - detectedAt.getTime()) / 1000;
      await this.memory.record(`${anomaly.service}:${action.toLowerCase()}`, action.toLowerCase(), success!);
    }
    await this.audit(anomaly.service, action, autoExecuted, success, decisionLatencyMs, ev, runId, mttrSeconds);

    return {
      incidentId: ev.incidentId, runId, service: anomaly.service,
      detectedAt: detectedAt.toISOString(),
      resolvedAt: autoExecuted ? new Date().toISOString() : undefined,
      mttrSeconds,
      decisionLatencyMs, llmLatencyMs: 0, pipeline: 'rulebased' as any,
      rcaCategory: 'N/A', recommendedAction: action,
      C: 1, B: 0, H: 0, R: 0, theta: 0, agreement: 1, grounded: true,
      autoExecuted, escalated: !autoExecuted, shadow: false, success, llmCostTokens: 0,
    };
  }

  private async exec(svc: string, action: string): Promise<boolean> {
    try {
      if (action === 'ROLLOUT_RESTART') return await this.k8s.rolloutRestart(svc);
      if (action === 'SCALE_UP') {
        const c = await this.k8s.getReplicas(svc);
        return await this.k8s.scaleDeployment(svc, Math.min(c + 1, 6));
      }
      return false;
    } catch (e) { this.logger.error(`exec failed: ${(e as Error).message}`); return false; }
  }

  /** Same 90s recovery probe as the orchestrator (fair comparison). */
  private async recovered(service: string, windowSec = 90, threshold = 0.05): Promise<boolean> {
    const deadline = Date.now() + windowSec * 1000;
    const promql = this.prom.errorRateQuery(service);
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5000));
      if (await this.prom.queryScalar(promql) < threshold) return true;
    }
    return (await this.prom.queryScalar(promql)) < threshold;
  }

  private async audit(service: string, action: string, exec: boolean, success: any,
                      lat: number, ev: any, runId: string, mttrSeconds?: number) {
    await this.prisma.auditLog.create({ data: {
      orgId: this.orgId,
      action: 'AUTO_REMEDIATION',
      resource: `service/${service}`,
      metadata: {
        pipeline: 'rulebased', runId, recommendedAction: action,
        autoExecuted: exec, success: success ?? null,
        decisionLatencyMs: lat, mttrSeconds: mttrSeconds ?? null,
        errorRate: ev.metrics.errorRate, p95: ev.metrics.p95LatencyMs,
      } as any,
    }}).catch((e) => this.logger.warn(`audit failed: ${(e as Error).message}`));
  }
}
