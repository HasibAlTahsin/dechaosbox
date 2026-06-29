import { Injectable, Logger } from '@nestjs/common';
import { PrometheusClient } from '../fusion/prometheus.client';
import { DependencyGraph } from '../risk/dependency-graph';
import { MemoryService } from '../memory/memory.service';
import { PrismaService } from '../prisma/prisma.service';
import { K8sService } from '../healer/k8s.service';
import { Anomaly } from '../detector/anomaly-detector.service';
import type { RemediationOutcome } from './remediation.orchestrator';

/**
 * MicroRCA baseline (Wu, Tordsson, Elmroth, Kao — NOMS 2020).
 * Faithful core: build an anomaly-weighted score per service, then run
 * Personalized PageRank over the service dependency graph to localize the
 * root cause. Metrics-only, no LLM, no grounding, no safety gate — matching
 * the original's design (contrast with dechaosbox's verified pipeline).
 */
@Injectable()
export class MicroRcaRemediation {
  private readonly logger = new Logger(MicroRcaRemediation.name);
  private readonly orgId = process.env.SYSTEM_ORG_ID ?? 'system';

  constructor(
    private readonly prom: PrometheusClient,
    private readonly graph: DependencyGraph,
    private readonly k8s: K8sService,
    private readonly memory: MemoryService,
    private readonly prisma: PrismaService,
  ) {}

  async handle(anomaly: Anomaly, runId = process.env.CURRENT_RUN_ID ?? ''): Promise<RemediationOutcome> {
    const t0 = Date.now();
    const detectedAt = anomaly.timestamp ?? new Date();

    const services = this.graph.allServices();
    // 1. anomaly weight per node: normalized deviation of errRate + p95 from baseline
    const weight = new Map<string, number>();
    for (const svc of services) {
      const err = await this.prom.queryScalar(this.prom.errorRateQuery(svc));
      const p95 = await this.prom.queryScalar(this.prom.p95Query(svc));
      const dErr = Math.max(0, err - 0.01);                 // 1% baseline
      const dLat = Math.max(0, (p95 - 100) / 1000);          // 100ms baseline → s
      weight.set(svc, dErr + dLat);
    }
    const wSum = [...weight.values()].reduce((a, b) => a + b, 0) || 1;
    const personalization = new Map<string, number>();
    for (const s of services) personalization.set(s, (weight.get(s) || 0) / wSum);

    // 2. Personalized PageRank over dependency edges (anomaly propagates upstream)
    const d = 0.85, iters = 50;
    let pr = new Map<string, number>();
    for (const s of services) pr.set(s, 1 / (services.length || 1));
    for (let k = 0; k < iters; k++) {
      const next = new Map<string, number>();
      for (const s of services) next.set(s, (1 - d) * (personalization.get(s) || 0));
      for (const s of services) {
        const deps = [...this.graph.transitiveDependents(s)];
        const share = (pr.get(s) || 0) / (deps.length || 1);
        for (const dep of deps) next.set(dep, (next.get(dep) || 0) + d * share);
      }
      pr = next;
    }

    // 3. highest PageRank = root cause
    let rootCause = anomaly.service, best = -1;
    for (const [s, v] of pr) if (v > best) { best = v; rootCause = s; }
    this.logger.log(`MicroRCA root cause: ${rootCause} (pr=${best.toFixed(4)})`);

    // 4. MicroRCA has no remediation policy → fixed rollout restart on root cause
    const action = 'ROLLOUT_RESTART';
    const decisionLatencyMs = Date.now() - t0;
    const ok = await this.k8s.rolloutRestart(rootCause).catch(() => false);
    const success = !!ok && await this.recovered(rootCause);
    const mttrSeconds = (Date.now() - detectedAt.getTime()) / 1000;
    await this.memory.record(`${rootCause}:rollout_restart`, 'rollout_restart', success);

    await this.prisma.auditLog.create({
      data: {
        orgId: this.orgId, action: 'AUTO_REMEDIATION', resource: `service/${rootCause}`,
        metadata: { pipeline: 'microrca', runId, recommendedAction: action,
          autoExecuted: true, success, decisionLatencyMs, rootCause,
          rootCausePR: best, mttrSeconds } as any,
      },
    }).catch((e) => this.logger.warn(`audit failed: ${(e as Error).message}`));

    return {
      incidentId: `microrca-${runId}`, runId, service: rootCause,
      detectedAt: detectedAt.toISOString(), resolvedAt: new Date().toISOString(),
      mttrSeconds, decisionLatencyMs, llmLatencyMs: 0, pipeline: 'microrca' as any,
      rcaCategory: 'INFRA', recommendedAction: action,
      C: 1, B: 0, H: 0, R: 0, theta: 0, agreement: 1, grounded: true,
      autoExecuted: true, escalated: false, shadow: false, success, llmCostTokens: 0,
    };
  }

  private async recovered(service: string, windowSec = 90, threshold = 0.05): Promise<boolean> {
    const deadline = Date.now() + windowSec * 1000;
    const q = this.prom.errorRateQuery(service);
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5000));
      if (await this.prom.queryScalar(q) < threshold) return true;
    }
    return (await this.prom.queryScalar(q)) < threshold;
  }
}
