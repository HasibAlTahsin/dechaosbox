import { Injectable, Logger } from '@nestjs/common';
import { PrometheusClient } from '../fusion/prometheus.client';
import { RcaReport } from '../rca/rca.types';

export interface ClaimCheck {
  metric: string;
  claimed: number;
  actual: number;
  relError: number;       // 0..∞
  withinTolerance: boolean;
}

export interface GroundingResult {
  grounded: boolean;
  epsilon: number;
  checks: ClaimCheck[];
  claimCount: number;
  failedCount: number;
  rejectedReason?: string;
}

@Injectable()
export class GroundingService {
  private readonly logger = new Logger(GroundingService.name);
  private readonly epsilon = parseFloat(process.env.GROUNDING_EPSILON ?? '0.10'); // ±10%
  private readonly floor = 1e-4; // avoid divide-by-zero on near-zero metrics
  // If true, a report with ZERO verifiable numeric claims is treated as ungrounded
  // (the "require >=1 claim" policy from §7.5). Default false (guide behaviour).
  private readonly requireClaim = process.env.GROUNDING_REQUIRE_CLAIM === 'true';

  constructor(private readonly prom: PrometheusClient) {}

  /** Re-verify the LLM's numeric claims against raw Prometheus at the incident time. */
  async verify(report: RcaReport, service: string, atUnix: number): Promise<GroundingResult> {
    const checks: ClaimCheck[] = [];

    for (const claim of report.numericClaims) {
      const promql = this.queryFor(claim.metric, service);
      if (!promql) {
        // Unknown metric name → cannot ground → skip but note
        this.logger.warn(`No PromQL mapping for claimed metric "${claim.metric}"`);
        continue;
      }
      let actual = await this.prom.queryScalar(promql, atUnix);
      // normalize units: LLM may claim error rate as 12 (%) or 0.12 (ratio)
      const claimed = this.normalize(claim.metric, Number(claim.claimedValue));
      actual = this.normalize(claim.metric, actual);

      const relError = Math.abs(claimed - actual) / Math.max(Math.abs(actual), this.floor);
      const withinTolerance = relError <= this.epsilon;
      checks.push({
        metric: claim.metric, claimed, actual,
        relError: Number(relError.toFixed(3)), withinTolerance,
      });
    }

    const failed = checks.filter(c => !c.withinTolerance);

    // Grounding decision:
    //  - any claim out of tolerance        → ungrounded
    //  - zero verifiable claims + require   → ungrounded (weak evidence)
    //  - zero verifiable claims + !require  → grounded (guide default)
    let grounded: boolean;
    let reason: string | undefined;
    if (checks.length === 0) {
      grounded = !this.requireClaim;
      if (!grounded) reason = 'No verifiable numeric claims (require-claim policy)';
    } else if (failed.length > 0) {
      grounded = false;
      reason = `Ungrounded claims: ${failed.map(c =>
        `${c.metric}(claimed=${c.claimed}, actual=${c.actual}, err=${(c.relError * 100).toFixed(0)}%)`).join('; ')}`;
    } else {
      grounded = true;
    }

    const result: GroundingResult = {
      grounded, epsilon: this.epsilon, checks,
      claimCount: checks.length, failedCount: failed.length,
      rejectedReason: reason,
    };
    if (!grounded) this.logger.warn(`Grounding REJECTED: ${reason}`);
    else this.logger.log(`Grounding OK: ${checks.length} claim(s) verified within ±${(this.epsilon*100).toFixed(0)}%`);
    return result;
  }

  /** Map canonical metric name → the SAME PromQL used in fusion (apples-to-apples). */
  private queryFor(metric: string, svc: string): string | null {
    switch (metric) {
      case 'errorRate':    return this.prom.errorRateQuery(svc);
      case 'p95LatencyMs': return this.prom.p95Query(svc);
      case 'p99LatencyMs': return this.prom.p99Query(svc);
      case 'requestRate':  return this.prom.reqRateQuery(svc);
      case 'cpuUsage':     return this.prom.cpuQuery(svc);
      case 'memoryUsage':  return this.prom.memQuery(svc);
      case 'podRestarts':  return this.prom.restartsQuery(svc);
      default: return null;
    }
  }

  /** Normalize claimed/actual to the same unit so comparison is fair. */
  private normalize(metric: string, value: number): number {
    if (!Number.isFinite(value)) return 0;
    if (metric === 'errorRate' || metric === 'cpuUsage' || metric === 'memoryUsage') {
      // accept both ratio (0.12) and percent (12) — convert percent→ratio
      return value > 1.5 ? value / 100 : value;
    }
    return value;
  }
}
