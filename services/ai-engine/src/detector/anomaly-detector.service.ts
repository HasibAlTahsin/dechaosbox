import { Injectable, Logger } from '@nestjs/common';
import fetch from 'node-fetch';

export interface Anomaly {
  service: string;
  type: 'HIGH_ERROR_RATE' | 'HIGH_LATENCY' | 'POD_RESTART_LOOP';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  confidence: number;
  errorRate: number;
  timestamp: Date;
}

@Injectable()
export class AnomalyDetectorService {
  private readonly logger = new Logger(AnomalyDetectorService.name);
  private baselines = new Map<string, { errorRate: number }>();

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
    const baseline = this.baselines.get(service) || { errorRate: 0.01 };
    this.baselines.set(service, {
      errorRate: baseline.errorRate * 0.95 + current.errorRate * 0.05,
    });

    if (current.errorRate > baseline.errorRate * 3 && current.errorRate > 0.05) {
      return {
        service,
        type: 'HIGH_ERROR_RATE',
        severity: current.errorRate > 0.2 ? 'CRITICAL' : 'HIGH',
        confidence: Math.min(0.99, (current.errorRate / baseline.errorRate) * 0.3),
        errorRate: current.errorRate,
        timestamp: new Date(),
      };
    }
    return null;
  }

  private async fetchMetrics(service: string): Promise<{ errorRate: number }> {
    const promUrl = process.env.PROMETHEUS_URL || 'http://localhost:9090';
    const query = encodeURIComponent(
      `sum(rate(http_requests_total{job="${service}",status=~"5.."}[5m])) / sum(rate(http_requests_total{job="${service}"}[5m]))`,
    );
    try {
      const res: any = await fetch(`${promUrl}/api/v1/query?query=${query}`).then((r) => r.json());
      const value = parseFloat(res?.data?.result?.[0]?.value?.[1] || '0');
      return { errorRate: isNaN(value) ? 0 : value };
    } catch (e) {
      this.logger.error(`Failed to fetch metrics for ${service}: ${e}`);
      return { errorRate: 0 };
    }
  }
}
