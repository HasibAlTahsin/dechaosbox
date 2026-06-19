import { Injectable, Logger } from '@nestjs/common';
import { DependencyGraph } from './dependency-graph';
import { HistoryService } from './history.service';
import { RcaReport } from '../rca/rca.types';

export interface RiskAssessment {
  R: number;
  C: number; B: number; H: number; A: number;   // A = self-consistency agreement
  alpha: number; beta: number; gamma: number; delta: number;
  theta: number;
  autoApproved: boolean;
  affectedServices: string[];
  reasoning: string;
}

@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);
  // 4-term weighting: confidence (C), blast (B), history (H), agreement (A).
  // C and A are distinct signals: C is per-sample aggregate confidence,
  // A is cross-sample consensus (k=5 self-consistency). Both feed risk.
  private readonly alpha = parseFloat(process.env.RISK_ALPHA ?? '0.3');  // (1 - C)
  private readonly beta  = parseFloat(process.env.RISK_BETA  ?? '0.3');  // B
  private readonly gamma = parseFloat(process.env.RISK_GAMMA ?? '0.15'); // (1 - H)
  private readonly delta = parseFloat(process.env.RISK_DELTA ?? '0.25'); // (1 - A)

  // Hard-blocked actions NEVER auto-execute regardless of R or confidence.
  // Always require explicit human approval (see Responsible Deployment §8.6).
  private readonly HARD_BLOCK = new Set([
    'ROLLBACK_DEPLOY',
    'DELETE_USER_DATA',
    'RBAC_CHANGE',
  ]);

  constructor(
    private readonly graph: DependencyGraph,
    private readonly history: HistoryService,
  ) {
    const sum = this.alpha + this.beta + this.gamma + this.delta;
    if (Math.abs(sum - 1) > 1e-6) this.logger.warn(`α+β+γ+δ=${sum} (should be 1)`);
  }

  async assess(report: RcaReport, theta: number): Promise<RiskAssessment> {
    const C = report.confidence;
    const A = report.agreement;   // ← from Part 5 self-consistency (already computed)
    const B = this.graph.blastRadius(report.affectedServices[0] ?? 'unknown');
    const H = await this.history.successRate(
      report.affectedServices[0] ?? 'unknown', report.recommendedAction);

    const R = this.alpha * (1 - C)
            + this.beta  * B
            + this.gamma * (1 - H)
            + this.delta * (1 - A);

    const autoApproved = R <= theta
      && report.recommendedAction !== 'HUMAN_ESCALATION'
      && report.recommendedAction !== 'NO_ACTION'
      && !this.HARD_BLOCK.has(report.recommendedAction);

    const reasoning =
      `R=${R.toFixed(3)} (θ=${theta}). C=${C.toFixed(2)} B=${B.toFixed(2)} H=${H.toFixed(2)} A=${A.toFixed(2)}. ` +
      `α=${this.alpha} β=${this.beta} γ=${this.gamma} δ=${this.delta}. ` +
      (autoApproved ? 'AUTO-APPROVED' :
        (this.HARD_BLOCK.has(report.recommendedAction) ? 'HARD-BLOCKED' :
        R > theta ? 'R exceeds θ → human escalation' : 'no actionable recommendation'));

    return {
      R: Number(R.toFixed(4)),
      C, B: Number(B.toFixed(3)), H: Number(H.toFixed(3)), A: Number(A.toFixed(3)),
      alpha: this.alpha, beta: this.beta, gamma: this.gamma, delta: this.delta, theta,
      autoApproved,
      affectedServices: [
        ...this.graph.transitiveDependents(report.affectedServices[0] ?? ''),
        ...(report.affectedServices ?? []),
      ],
      reasoning,
    };
  }
}
