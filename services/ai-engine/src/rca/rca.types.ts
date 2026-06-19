export type RecommendedAction =
  | 'ROLLOUT_RESTART'
  | 'SCALE_UP'
  | 'SCALE_DOWN'
  | 'ROLLBACK_DEPLOY'
  | 'NO_ACTION'
  | 'HUMAN_ESCALATION';

export type RootCauseCategory =
  | 'CODE_BUG' | 'CONFIG' | 'INFRA' | 'DEPENDENCY' | 'TRAFFIC' | 'RESOURCE' | 'UNKNOWN';

export interface RcaSample {
  primaryCause: string;
  category: RootCauseCategory;
  confidence: number;             // 0..1 (C)
  evidence: string[];
  numericClaims: Array<{ metric: string; claimedValue: number; unit: string }>;
  recommendedAction: RecommendedAction;
  affectedServices: string[];
  reasoning: string;
}

export interface RcaReport extends RcaSample {
  // self-consistency aggregation
  votes: number;                  // how many of k samples agreed on category
  k: number;                      // total samples
  agreement: number;              // votes / k
  samples: RcaSample[];           // all k raw samples (for audit)
  llmProvider: string;
  llmModel: string;
  totalLatencyMs: number;
  totalTokens: number;
}
