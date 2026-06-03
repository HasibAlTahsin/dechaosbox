import { Injectable, Logger } from '@nestjs/common';
import fetch from 'node-fetch';

export interface Anomaly {
  service: string;
  type: 'HIGH_ERROR_RATE' | 'HIGH_LATENCY' | 'POD_RESTART_LOOP';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidence: number;
  errorRate: number;
  latencyP95?: number;
  timestamp: Date;
}

@Injectable()
export class AnomalyDetectorService {
  private readonly logger = new Logger(AnomalyDetectorService.name);
  private baselines = new Map<string, { errorRate: number; latencyP95: number }>();
  private readonly LATENCY_THRESHOLD = 1.0; // 1s p95 — এর বেশি unhealthy

  async detect(service: string): Promise<Anomaly | null> {
    // TEST override — env দিয়ে force anomaly (live demo only)
    if (process.env.FORCE_ANOMALY === service) {
      this.logger.warn(`🧪 FORCE_ANOMALY active for ${service} (test mode)`);
      return {
        service,
        type: 'HIGH_ERROR_RATE',
        severity: 'HIGH',
        confidence: 0.9,
        errorRate: 0.5,
        timestamp: new Date(),
      };
    }

    const current = await this.fetchMetrics(service);
    const baseline = this.baselines.get(service) || { errorRate: 0.01, latencyP95: 0.1 };
    // EWMA baseline update (দুই metric)
    this.baselines.set(service, {
      errorRate: baseline.errorRate * 0.95 + current.errorRate * 0.05,
      latencyP95: baseline.latencyP95 * 0.95 + current.latencyP95 * 0.05,
    });

    // Signal 1: High error rate
    if (current.errorRate > baseline.errorRate * 3 && current.errorRate > 0.05) {
      return {
        service,
        type: 'HIGH_ERROR_RATE',
        severity: current.errorRate > 0.2 ? 'CRITICAL' : 'HIGH',
        confidence: Math.min(0.99, (current.errorRate / baseline.errorRate) * 0.3),
        errorRate: current.errorRate,
        latencyP95: current.latencyP95,
        timestamp: new Date(),
      };
    }

    // Signal 2: High latency (multi-metric — error না হলেও slow service ধরে)
    if (current.latencyP95 > this.LATENCY_THRESHOLD && current.latencyP95 > baseline.latencyP95 * 2) {
      return {
        service,
        type: 'HIGH_LATENCY',
        severity: current.latencyP95 > 3 ? 'CRITICAL' : 'HIGH',
        confidence: Math.min(0.95, (current.latencyP95 / this.LATENCY_THRESHOLD) * 0.4),
        errorRate: current.errorRate,
        latencyP95: current.latencyP95,
        timestamp: new Date(),
      };
    }

    return null;
  }

  private async fetchMetrics(service: string): Promise<{ errorRate: number; latencyP95: number }> {
    const promUrl = process.env.PROMETHEUS_URL || 'http://localhost:9090';
    const errorQuery = encodeURIComponent(
      `sum(rate(http_requests_total{job="${service}",status=~"5.."}[5m])) / sum(rate(http_requests_total{job="${service}"}[5m]))`,
    );
    const latencyQuery = encodeURIComponent(
      `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket{job="${service}"}[5m])) by (le))`,
    );
    try {
      const [errRes, latRes]: any = await Promise.all([
        fetch(`${promUrl}/api/v1/query?query=${errorQuery}`).then((r) => r.json()),
        fetch(`${promUrl}/api/v1/query?query=${latencyQuery}`).then((r) => r.json()),
      ]);
      const errVal = parseFloat(errRes?.data?.result?.[0]?.value?.[1] || '0');
      const latVal = parseFloat(latRes?.data?.result?.[0]?.value?.[1] || '0');
      return {
        errorRate: isNaN(errVal) ? 0 : errVal,
        latencyP95: isNaN(latVal) ? 0 : latVal,
      };
    } catch (e) {
      this.logger.error(`Failed to fetch metrics for ${service}: ${e}`);
      return { errorRate: 0, latencyP95: 0 };
    }
  }
}
