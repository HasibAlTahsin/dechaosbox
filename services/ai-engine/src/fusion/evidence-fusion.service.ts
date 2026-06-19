import { Injectable, Logger } from '@nestjs/common';
import { PrometheusClient } from './prometheus.client';
import { LokiClient } from './loki.client';
import { TempoClient } from './tempo.client';
import { EvidenceBundle } from './evidence.types';
import { randomUUID } from 'crypto';

@Injectable()
export class EvidenceFusionService {
  private readonly logger = new Logger(EvidenceFusionService.name);
  private readonly windowSec = parseInt(process.env.FUSION_WINDOW_SEC ?? '300', 10);

  constructor(
    private readonly prom: PrometheusClient,
    private readonly loki: LokiClient,
    private readonly tempo: TempoClient,
  ) {}

  async build(anomaly: { service: string; type: string; severity: string; detectedAt: Date }): Promise<EvidenceBundle> {
    const to = anomaly.detectedAt;
    const from = new Date(to.getTime() - this.windowSec * 1000);
    const svc = anomaly.service;
    const atUnix = Math.floor(to.getTime() / 1000);

    // Parallel pulls
    const [errorRate, p95, p99, reqRate, cpu, mem, restarts, logLines, traceData] =
      await Promise.all([
        this.prom.queryScalar(this.prom.errorRateQuery(svc), atUnix),
        this.prom.queryScalar(this.prom.p95Query(svc), atUnix),
        this.prom.queryScalar(this.prom.p99Query(svc), atUnix),
        this.prom.queryScalar(this.prom.reqRateQuery(svc), atUnix),
        this.prom.queryScalar(this.prom.cpuQuery(svc), atUnix),
        this.prom.queryScalar(this.prom.memQuery(svc), atUnix),
        this.prom.queryScalar(this.prom.restartsQuery(svc), atUnix),
        this.loki.queryErrors(svc, from.getTime(), to.getTime()),
        this.tempo.querySlowSpans(svc, Math.floor(from.getTime() / 1000), atUnix),
      ]);

    const bundle: EvidenceBundle = {
      incidentId: randomUUID(),
      service: svc,
      anomalyType: anomaly.type,
      severity: anomaly.severity,
      window: { fromIso: from.toISOString(), toIso: to.toISOString(), seconds: this.windowSec },
      metrics: {
        errorRate,
        errorRatePctString: `${(errorRate * 100).toFixed(1)}%`,
        p95LatencyMs: Math.round(p95),
        p99LatencyMs: Math.round(p99),
        requestRate: Number(reqRate.toFixed(2)),
        cpuUsage: Number(cpu.toFixed(3)),
        memoryUsage: Number(mem.toFixed(3)),
        podRestarts: Math.round(restarts),
      },
      logs: {
        errorCount: logLines.length,
        sample: logLines.slice(0, 40).map(l => l.slice(0, 300)),
      },
      traces: {
        slowSpanCount: traceData.slow.length,
        errorSpanCount: traceData.errorSpanCount,
        topSlowSpans: traceData.slow.slice(0, 10),
        servicesInvolved: traceData.servicesInvolved,
      },
      recentDeploys: [],
    };

    this.logger.log(`Evidence built for ${svc}: errRate=${bundle.metrics.errorRatePctString}, `
      + `p95=${bundle.metrics.p95LatencyMs}ms, logs=${bundle.logs.errorCount}, `
      + `slowSpans=${bundle.traces.slowSpanCount}`);
    return bundle;
  }
}
