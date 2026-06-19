export interface EvidenceBundle {
  incidentId: string;
  service: string;
  anomalyType: string;            // HIGH_ERROR_RATE | HIGH_LATENCY | ...
  severity: string;
  window: { fromIso: string; toIso: string; seconds: number };

  // Pre-computed numeric facts (used later for grounding check)
  metrics: {
    errorRate: number;            // 0..1
    errorRatePctString: string;   // e.g. "12.3%"
    p95LatencyMs: number;
    p99LatencyMs: number;
    requestRate: number;          // req/s
    cpuUsage: number;             // 0..1
    memoryUsage: number;          // 0..1
    podRestarts: number;
  };

  logs: {
    errorCount: number;
    sample: string[];             // up to N error/warn lines, truncated
  };

  traces: {
    slowSpanCount: number;
    errorSpanCount: number;
    topSlowSpans: Array<{
      service: string; name: string; durationMs: number; status: string;
    }>;
    servicesInvolved: string[];   // for dependency context
  };

  recentDeploys: Array<{ service: string; revision: string; atIso: string }>;
}
