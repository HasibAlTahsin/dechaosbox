import { Injectable, Logger } from '@nestjs/common';
import { EvidenceFusionService } from '../fusion/evidence-fusion.service';
import { PrometheusClient } from '../fusion/prometheus.client';
import { RcaService } from '../rca/rca.service';
import { K8sService } from '../healer/k8s.service';
import { MemoryService } from '../memory/memory.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemediationOutcome } from './remediation.orchestrator';
import { Anomaly } from '../detector/anomaly-detector.service';

/**
 * Baseline 2 — Pure LLM (naive "let the LLM drive").
 * Uses the SAME LLM RCA as dechaosbox, but executes whatever the LLM recommends —
 * NO grounding check, NO risk score, NO theta gate. Expected: higher FPR.
 * This isolates the contribution of dechaosbox's safety gate + grounding.
 */
@Injectable()
export class PureLlmRemediation {
  private readonly logger = new Logger(PureLlmRemediation.name);
  private readonly orgId = process.env.SYSTEM_ORG_ID ?? 'system';

  constructor(
    private readonly fusion: EvidenceFusionService,
    private readonly prom: PrometheusClient,
    private readonly rca: RcaService,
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

    // Same LLM RCA (k=5) — but NO grounding, NO risk gate after it.
    const report = await this.rca.analyze(ev);
    const decisionLatencyMs = Date.now() - t0;

    // Execute whatever the LLM says (only skip NO_ACTION / explicit escalation).
    const action = report.recommendedAction;
    const autoExecuted = action !== 'NO_ACTION' && action !== 'HUMAN_ESCALATION';
    let success: boolean | undefined;
    let mttrSeconds: number | undefined;

    if (autoExecuted) {
      const ok = await this.exec(anomaly.service, action);
      success = ok && await this.recovered(anomaly.service);
      mttrSeconds = (Date.now() - detectedAt.getTime()) / 1000;
      await this.memory.record(`${anomaly.service}:${action.toLowerCase()}`, action.toLowerCase(), success!);
    }

    await this.prisma.auditLog.create({ data: {
      orgId: this.orgId,
      action: 'AUTO_REMEDIATION',
      resource: `service/${anomaly.service}`,
      metadata: {
        pipeline: 'pure_llm', runId, recommendedAction: action,
        autoExecuted, success: success ?? null, confidence: report.confidence,
        agreement: report.agreement, rcaCategory: report.category,
        decisionLatencyMs, llmLatencyMs: report.totalLatencyMs,
        mttrSeconds: mttrSeconds ?? null, tokens: report.totalTokens,
      } as any,
    }}).catch((e) => this.logger.warn(`audit failed: ${(e as Error).message}`));

    return {
      incidentId: ev.incidentId, runId, service: anomaly.service,
      detectedAt: detectedAt.toISOString(),
      resolvedAt: autoExecuted ? new Date().toISOString() : undefined,
      mttrSeconds,
      decisionLatencyMs, llmLatencyMs: report.totalLatencyMs, pipeline: 'pure_llm' as any,
      rcaCategory: report.category, recommendedAction: action,
      C: report.confidence, B: 0, H: 0, R: 0, theta: 0, agreement: report.agreement,
      grounded: false, autoExecuted, escalated: !autoExecuted, shadow: false,
      success, llmCostTokens: report.totalTokens,
    };
  }

  private async exec(svc: string, action: string): Promise<boolean> {
    try {
      if (action === 'ROLLOUT_RESTART') return await this.k8s.rolloutRestart(svc);
      if (action === 'SCALE_UP') {
        const c = await this.k8s.getReplicas(svc);
        return await this.k8s.scaleDeployment(svc, Math.min(c + 1, 6));
      }
      if (action === 'SCALE_DOWN') {
        const c = await this.k8s.getReplicas(svc);
        return await this.k8s.scaleDeployment(svc, Math.max(c - 1, 1));
      }
      // pure-LLM has NO hard-block — it will attempt whatever the LLM says (that's the point).
      if (action === 'ROLLBACK_DEPLOY') return false; // K8sService has no rollback; treat as no-op fail
      return false;
    } catch (e) { this.logger.error(`exec failed: ${(e as Error).message}`); return false; }
  }

  private async recovered(service: string, windowSec = 90, threshold = 0.05): Promise<boolean> {
    const deadline = Date.now() + windowSec * 1000;
    const promql = this.prom.errorRateQuery(service);
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5000));
      if (await this.prom.queryScalar(promql) < threshold) return true;
    }
    return (await this.prom.queryScalar(promql)) < threshold;
  }
}
