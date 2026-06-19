import { Injectable, Logger } from '@nestjs/common';
import { EvidenceFusionService } from '../fusion/evidence-fusion.service';
import { PrometheusClient } from '../fusion/prometheus.client';
import { RcaService } from '../rca/rca.service';
import { RiskService } from '../risk/risk.service';
import { GroundingService } from '../grounding/grounding.service';
import { ThetaService } from './theta.service';
import { K8sService } from '../healer/k8s.service';
import { MemoryService } from '../memory/memory.service';
import { PrismaService } from '../prisma/prisma.service';
import { Anomaly } from '../detector/anomaly-detector.service';

export interface RemediationOutcome {
  incidentId: string;
  runId: string;
  service: string;
  detectedAt: string;
  resolvedAt?: string;
  mttrSeconds?: number;
  decisionLatencyMs: number;
  llmLatencyMs: number;
  pipeline: 'dechaosbox';
  rcaCategory: string;
  recommendedAction: string;
  C: number; B: number; H: number; R: number; theta: number;
  agreement: number;
  grounded: boolean;
  autoExecuted: boolean;
  escalated: boolean;
  shadow: boolean;
  success?: boolean;
  llmCostTokens: number;
}

@Injectable()
export class RemediationOrchestrator {
  private readonly logger = new Logger(RemediationOrchestrator.name);
  private readonly orgId = process.env.SYSTEM_ORG_ID ?? 'system';

  constructor(
    private readonly fusion: EvidenceFusionService,
    private readonly rca: RcaService,
    private readonly grounding: GroundingService,
    private readonly risk: RiskService,
    private readonly theta: ThetaService,
    private readonly k8s: K8sService,
    private readonly memory: MemoryService,
    private readonly prisma: PrismaService,
    private readonly prom: PrometheusClient,
  ) {}

  /** Triggered by anomaly-detector or experiment harness. Runs the full safety-gated pipeline. */
  async handle(anomaly: Anomaly, runId = process.env.CURRENT_RUN_ID ?? ''): Promise<RemediationOutcome> {
    const t0 = Date.now();
    const detectedAt = anomaly.timestamp ?? new Date();
    const atUnix = Math.floor(detectedAt.getTime() / 1000);

    // 1. Evidence fusion (fusion.build expects {service,type,severity,detectedAt})
    const ev = await this.fusion.build({
      service: anomaly.service, type: anomaly.type,
      severity: anomaly.severity, detectedAt,
    });

    // 2. LLM RCA (k=5 self-consistency)
    const report = await this.rca.analyze(ev);

    // 3. Grounding check (verify numeric claims vs PromQL)
    const grounding = await this.grounding.verify(report, anomaly.service, atUnix);

    // 4. Risk assessment (4-term, against current θ)
    const theta = await this.theta.current();
    const assessment = await this.risk.assess(report, theta);

    const decisionLatencyMs = Date.now() - t0;

    // Decision: auto-execute only if grounded AND risk-approved.
    // SHADOW_MODE=true → log proposed action but never execute (responsible rollout).
    const shadow = process.env.SHADOW_MODE === 'true';
    const autoExecute = grounding.grounded && assessment.autoApproved && !shadow;
    const escalated = !autoExecute;

    const outcome: RemediationOutcome = {
      incidentId: ev.incidentId, runId, service: anomaly.service,
      detectedAt: detectedAt.toISOString(),
      decisionLatencyMs, llmLatencyMs: report.totalLatencyMs,
      pipeline: 'dechaosbox',
      rcaCategory: report.category, recommendedAction: report.recommendedAction,
      C: report.confidence, B: assessment.B, H: assessment.H, R: assessment.R, theta,
      agreement: report.agreement, grounded: grounding.grounded,
      autoExecuted: autoExecute, escalated, shadow,
      llmCostTokens: report.totalTokens,
    };

    // 5. Execute (or escalate)
    if (autoExecute) {
      const ok = await this.execute(anomaly.service, report.recommendedAction);
      outcome.resolvedAt = new Date().toISOString();
      outcome.mttrSeconds = (Date.now() - detectedAt.getTime()) / 1000;
      // 6. Post-action recovery probe
      const recovered = await this.verifyRecovery(anomaly.service);
      outcome.success = ok && recovered;
      // 7. Feedback: AI Memory (updates H) + audit (feeds FPR/θ)
      await this.memory.record(
        `${anomaly.service}:${report.recommendedAction.toLowerCase()}`,
        report.recommendedAction.toLowerCase(), outcome.success!);
      await this.audit('AUTO_REMEDIATION', outcome, report, grounding, assessment);
      this.logger.log(`AUTO ${report.recommendedAction} on ${anomaly.service} → success=${outcome.success} R=${assessment.R}`);
    } else {
      // SHADOW or genuine escalation — both logged, neither executes
      const tag = shadow && grounding.grounded && assessment.autoApproved ? 'SHADOW' : 'HUMAN_ESCALATION';
      await this.audit(tag === 'SHADOW' ? 'SHADOW_PROPOSED' : 'HUMAN_ESCALATION',
                       outcome, report, grounding, assessment);
      this.logger.warn(`${tag} ${anomaly.service}: grounded=${grounding.grounded} approved=${assessment.autoApproved} R=${assessment.R} θ=${theta}`);
    }

    return outcome;
  }

  private async execute(service: string, action: string): Promise<boolean> {
    try {
      switch (action) {
        case 'ROLLOUT_RESTART': return await this.k8s.rolloutRestart(service);
        case 'SCALE_UP': {
          const cur = await this.k8s.getReplicas(service);
          return await this.k8s.scaleDeployment(service, Math.min(cur + 1, 6));
        }
        case 'SCALE_DOWN': {
          const cur = await this.k8s.getReplicas(service);
          return await this.k8s.scaleDeployment(service, Math.max(cur - 1, 2));
        }
        // ROLLBACK_DEPLOY is HARD_BLOCKED (never reaches here via auto path), but guard anyway:
        case 'ROLLBACK_DEPLOY': return false;
        default: return false;
      }
    } catch (e) { this.logger.error(`Execute failed: ${(e as Error).message}`); return false; }
  }

  /** Post-action recovery probe: poll Prometheus until error rate drops below threshold. */
  private async verifyRecovery(service: string, windowSec = 90, threshold = 0.05): Promise<boolean> {
    const deadline = Date.now() + windowSec * 1000;
    const promql = this.prom.errorRateQuery(service);
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5000));
      const errRate = await this.prom.queryScalar(promql);
      if (errRate < threshold) return true;
    }
    return (await this.prom.queryScalar(promql)) < threshold;
  }

  /** Write audit row matching the AuditLog schema (orgId + resource required). */
  private async audit(action: string, outcome: RemediationOutcome, report: any, grounding: any, assessment: any) {
    await this.prisma.auditLog.create({
      data: {
        orgId: this.orgId,                    // required field
        action,                                // AUTO_REMEDIATION | HUMAN_ESCALATION | SHADOW_PROPOSED
        resource: `service/${outcome.service}`, // required field
        metadata: {
          incidentId: outcome.incidentId,
          runId: outcome.runId,
          pipeline: outcome.pipeline,
          success: outcome.success ?? null,
          R: assessment.R, C: assessment.C, B: assessment.B, H: assessment.H,
          A: assessment.A, theta: assessment.theta,
          grounded: grounding.grounded, groundingChecks: grounding.checks,
          agreement: report.agreement, rcaCategory: report.category,
          recommendedAction: report.recommendedAction,
          autoExecuted: outcome.autoExecuted, shadow: outcome.shadow,
          decisionLatencyMs: outcome.decisionLatencyMs, llmLatencyMs: outcome.llmLatencyMs,
          mttrSeconds: outcome.mttrSeconds ?? null,
          tokens: outcome.llmCostTokens,
        } as any,
      },
    }).catch((e) => this.logger.warn(`audit write failed: ${(e as Error).message}`));
  }
}
