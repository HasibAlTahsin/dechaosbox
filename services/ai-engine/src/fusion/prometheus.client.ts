import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class PrometheusClient {
  private readonly logger = new Logger(PrometheusClient.name);
  private readonly base = process.env.PROMETHEUS_URL ?? 'http://prometheus:9090';

  /** Instant query → single scalar (0 on failure). */
  async queryScalar(promql: string, atUnix?: number): Promise<number> {
    const params = new URLSearchParams({ query: promql });
    if (atUnix) params.set('time', String(atUnix));
    try {
      const res = await fetch(`${this.base}/api/v1/query?${params}`);
      const json: any = await res.json();
      const v = json?.data?.result?.[0]?.value?.[1];
      const n = v != null ? parseFloat(v) : 0;
      return Number.isFinite(n) ? n : 0;
    } catch (e) {
      this.logger.warn(`PromQL failed: ${promql} — ${(e as Error).message}`);
      return 0;
    }
  }

  // ---- Canonical queries (also reused by the grounding check) ----
  // Sock Shop services expose `request_duration_seconds` (a histogram with a
  // status_code label) instead of dechaosbox's `http_requests_total`. Detect the
  // domain by service name and emit the matching PromQL so one pipeline covers both.
  private static readonly SOCKSHOP = new Set(
    (process.env.SOCKSHOP_SERVICES ?? 'front-end,catalogue,carts,orders,user')
      .split(',').map(x => x.trim()).filter(Boolean),
  );
  private isSockShop(svc: string): boolean {
    return PrometheusClient.SOCKSHOP.has(svc);
  }

  errorRateQuery(svc: string) {
    if (this.isSockShop(svc)) {
      return `sum(rate(request_duration_seconds_count{job="${svc}",status_code=~"5.."}[5m])) `
           + `/ clamp_min(sum(rate(request_duration_seconds_count{job="${svc}"}[5m])), 0.0001)`;
    }
    return `sum(rate(http_requests_total{job="${svc}",status=~"5.."}[5m])) `
         + `/ clamp_min(sum(rate(http_requests_total{job="${svc}"}[5m])), 0.0001)`;
  }
  p95Query(svc: string) {
    const metric = this.isSockShop(svc) ? 'request_duration_seconds_bucket' : 'http_request_duration_seconds_bucket';
    return `histogram_quantile(0.95, sum(rate(${metric}`
         + `{job="${svc}"}[5m])) by (le)) * 1000`;
  }
  p99Query(svc: string) {
    const metric = this.isSockShop(svc) ? 'request_duration_seconds_bucket' : 'http_request_duration_seconds_bucket';
    return `histogram_quantile(0.99, sum(rate(${metric}`
         + `{job="${svc}"}[5m])) by (le)) * 1000`;
  }
  reqRateQuery(svc: string) {
    const metric = this.isSockShop(svc) ? 'request_duration_seconds_count' : 'http_requests_total';
    return `sum(rate(${metric}{job="${svc}"}[1m]))`;
  }
  cpuQuery(svc: string) {
    return `avg(rate(container_cpu_usage_seconds_total{pod=~"${svc}.*"}[5m]))`;
  }
  memQuery(svc: string) {
    return `avg(container_memory_working_set_bytes{pod=~"${svc}.*"}) `
         + `/ clamp_min(avg(container_spec_memory_limit_bytes{pod=~"${svc}.*"}), 1)`;
  }
  restartsQuery(svc: string) {
    return `sum(increase(kube_pod_container_status_restarts_total{pod=~"${svc}.*"}[10m]))`;
  }
}
