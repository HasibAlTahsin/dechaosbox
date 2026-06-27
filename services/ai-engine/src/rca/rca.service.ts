import { Injectable, Logger } from '@nestjs/common';
import { LlmClient } from './llm.client';
import { EvidenceBundle } from '../fusion/evidence.types';
import { RcaReport, RcaSample, RootCauseCategory } from './rca.types';
import { RCA_SYSTEM_PROMPT, buildRcaUserPrompt } from './rca.prompt';

@Injectable()
export class RcaService {
  private readonly logger = new Logger(RcaService.name);
  private readonly k = parseInt(process.env.RCA_SAMPLES ?? '5', 10);
  private readonly temps = (process.env.RCA_TEMPS ?? '0.5,0.55,0.6,0.65,0.7')
    .split(',').map(Number);
  private readonly minAgreement = parseFloat(process.env.RCA_MIN_AGREEMENT ?? '0.6'); // >=3/5

  constructor(private readonly llm: LlmClient) {}

  async analyze(ev: EvidenceBundle): Promise<RcaReport> {
    const system = RCA_SYSTEM_PROMPT;
    const user = buildRcaUserPrompt(ev);

    const samples: RcaSample[] = [];
    let totalLatency = 0, totalTokens = 0, provider = '', model = '';

    // Run k samples (sequential to respect rate limits)
    for (let i = 0; i < this.k; i++) {
      const temp = this.temps[i % this.temps.length];
      try {
        const r = await this.llm.complete(system, user, temp);
        provider = r.provider; model = r.model;
        totalLatency += r.latencyMs;
        totalTokens += (r.promptTokens ?? 0) + (r.completionTokens ?? 0);
        const parsed = this.parse(r.text);
        if (parsed) samples.push(parsed);
        else this.logger.warn(`RCA sample ${i}: unparseable JSON (skipped)`);
      } catch (e) {
        this.logger.warn(`RCA sample ${i} failed: ${(e as Error).message}`);
      }
    }

    if (samples.length === 0) {
      return this.escalation(ev, provider, model, totalLatency, totalTokens);
    }

    // Majority vote on category
    const counts = new Map<RootCauseCategory, number>();
    for (const s of samples) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    let winner: RootCauseCategory = 'UNKNOWN', votes = 0;
    for (const [cat, n] of counts) if (n > votes) { winner = cat; votes = n; }

    const agreement = votes / samples.length;
    const winning = samples.filter(s => s.category === winner)
      .sort((a, b) => b.confidence - a.confidence);
    const rep = winning[0];

    if (agreement < this.minAgreement) {
      this.logger.warn(`Self-consistency low (${votes}/${samples.length}) → escalation`);
      return {
        ...this.escalation(ev, provider, model, totalLatency, totalTokens),
        samples, votes, k: samples.length, agreement,
      };
    }

    const meanConf = winning.reduce((a, s) => a + s.confidence, 0) / winning.length;
    const aggregatedConfidence = Math.min(0.99, meanConf * agreement + meanConf * (1 - agreement) * 0.5);

    return {
      ...rep,
      confidence: Number(aggregatedConfidence.toFixed(3)),
      votes, k: samples.length, agreement: Number(agreement.toFixed(2)),
      samples,
      llmProvider: provider, llmModel: model,
      totalLatencyMs: totalLatency, totalTokens,
    };
  }

  /** Robust JSON parse: handles markdown fences, stray tokens (e.g. GigaChat's
   *  `"confidence": promptly 0.8`), and extra text around the JSON object. */
  private parse(text: string): RcaSample | null {
    const candidate = this.extractJson(text);
    if (!candidate) return null;
    let o: any;
    try {
      o = JSON.parse(candidate);
    } catch {
      // repair pass: strip non-numeric junk before numbers (e.g. "promptly 0.8" → "0.8")
      const repaired = candidate
        .replace(/:\s*[a-zA-Z]+\s+(-?\d)/g, ': $1')   // "key": word 0.8 → "key": 0.8
        .replace(/,(\s*[}\]])/g, '$1');               // trailing commas
      try { o = JSON.parse(repaired); } catch { return null; }
    }
    try {
      return {
        primaryCause: String(o.primaryCause ?? 'unknown'),
        category: (o.category ?? 'UNKNOWN'),
        confidence: typeof o.confidence === 'number'
          ? Math.max(0, Math.min(1, o.confidence))
          : (parseFloat(o.confidence) >= 0 ? Math.max(0, Math.min(1, parseFloat(o.confidence))) : 0.4),
        evidence: Array.isArray(o.evidence) ? o.evidence.map(String) : [],
        numericClaims: Array.isArray(o.numericClaims)
          ? o.numericClaims.map((c: any) => ({
              metric: c.metric,
              claimedValue: c.claimedValue ?? c.value,
              unit: c.unit ?? 'ratio',
            }))
          : [],
        recommendedAction: (o.recommendedAction ?? 'HUMAN_ESCALATION'),
        affectedServices: Array.isArray(o.affectedServices) ? o.affectedServices.map(String) : [],
        reasoning: String(o.reasoning ?? ''),
      };
    } catch { return null; }
  }

  /** Extract the first {...} JSON block, stripping markdown fences and prose. */
  private extractJson(text: string): string | null {
    if (!text) return null;
    let t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    return t.slice(start, end + 1);
  }

  private escalation(ev: EvidenceBundle, provider: string, model: string, lat: number, tok: number): RcaReport {
    return {
      primaryCause: 'LLM analysis inconclusive', category: 'UNKNOWN', confidence: 0,
      evidence: [], numericClaims: [], recommendedAction: 'HUMAN_ESCALATION',
      affectedServices: [ev.service], reasoning: 'Self-consistency failed or no parseable output.',
      votes: 0, k: this.k, agreement: 0, samples: [],
      llmProvider: provider, llmModel: model, totalLatencyMs: lat, totalTokens: tok,
    };
  }
}
