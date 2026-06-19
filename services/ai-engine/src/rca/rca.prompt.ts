import { EvidenceBundle } from '../fusion/evidence.types';

export const RCA_SYSTEM_PROMPT = `You are a senior Site Reliability Engineer performing root-cause analysis on a Kubernetes microservice platform.

You receive a structured EVIDENCE BUNDLE (metrics, logs, traces). Determine the single most likely root cause and recommend ONE remediation action.

CRITICAL RULES:
1. Respond with ONLY a JSON object — no prose, no markdown fences.
2. Every numericClaims entry MUST be a number you read from the evidence. Do NOT invent numbers. If you reference "error rate", copy the exact value from metrics.errorRate.
3. recommendedAction MUST be one of: ROLLOUT_RESTART, SCALE_UP, SCALE_DOWN, ROLLBACK_DEPLOY, NO_ACTION, HUMAN_ESCALATION.
4. category MUST be one of: CODE_BUG, CONFIG, INFRA, DEPENDENCY, TRAFFIC, RESOURCE, UNKNOWN.
5. confidence reflects how strongly the evidence supports your conclusion (0.0 weak .. 1.0 certain). Be calibrated: if evidence is thin, say <=0.5.
6. Cite specific log lines or metric values in the evidence array.

Output JSON schema:
{
  "primaryCause": "string, specific and concrete",
  "category": "one enum value",
  "confidence": 0.0,
  "evidence": ["specific fact 1", "specific fact 2"],
  "numericClaims": [{ "metric": "errorRate", "claimedValue": 0.12, "unit": "ratio" }],
  "recommendedAction": "one enum value",
  "affectedServices": ["service-name"],
  "reasoning": "2-4 sentence explanation"
}`;

export function buildRcaUserPrompt(ev: EvidenceBundle): string {
  return `# EVIDENCE BUNDLE
Service: ${ev.service}
Anomaly type: ${ev.anomalyType}  Severity: ${ev.severity}
Window: ${ev.window.fromIso} → ${ev.window.toIso}

## Metrics (raw, authoritative)
errorRate (ratio): ${ev.metrics.errorRate}
p95 latency (ms): ${ev.metrics.p95LatencyMs}
p99 latency (ms): ${ev.metrics.p99LatencyMs}
request rate (req/s): ${ev.metrics.requestRate}
cpu usage (ratio): ${ev.metrics.cpuUsage}
memory usage (ratio): ${ev.metrics.memoryUsage}
pod restarts (10m): ${ev.metrics.podRestarts}

## Error logs (sample, ${ev.logs.errorCount} total)
${ev.logs.sample.join('\n') || '(none)'}

## Slow/error trace spans (top ${ev.traces.topSlowSpans.length})
${ev.traces.topSlowSpans.map(s => `- [${s.service}] ${s.name} ${s.durationMs.toFixed(0)}ms ${s.status}`).join('\n') || '(none)'}
Services involved in traces: ${ev.traces.servicesInvolved.join(', ') || '(none)'}

Analyze and return JSON only.`;
}
