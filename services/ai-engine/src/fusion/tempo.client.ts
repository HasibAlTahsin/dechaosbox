import { Injectable, Logger } from '@nestjs/common';

export interface SimpleSpan {
  service: string; name: string; durationMs: number; status: string;
}

@Injectable()
export class TempoClient {
  private readonly logger = new Logger(TempoClient.name);
  private readonly base = process.env.TEMPO_URL ?? 'http://tempo:3200';

  /** Find slow/error traces touching a service, return simplified spans. */
  async querySlowSpans(service: string, fromSec: number, toSec: number, limit = 20): Promise<{
    slow: SimpleSpan[]; servicesInvolved: string[]; errorSpanCount: number;
  }> {
    const traceql = `{ resource.service.name = "${service}" && (duration > 500ms || status = error) }`;
    const params = new URLSearchParams({
      q: traceql, start: String(fromSec), end: String(toSec), limit: String(limit),
    });
    try {
      const res = await fetch(`${this.base}/api/search?${params}`);
      const json: any = await res.json();
      const traceIds: string[] = (json?.traces ?? []).map((t: any) => t.traceID).filter(Boolean);
      const slow: SimpleSpan[] = [];
      const services = new Set<string>();
      let errorSpanCount = 0;

      for (const id of traceIds.slice(0, 10)) {
        const t = await fetch(`${this.base}/api/traces/${id}`).then(r => r.json()).catch(() => null);
        for (const batch of (t?.batches ?? [])) {
          const svc = batch.resource?.attributes
            ?.find((a: any) => a.key === 'service.name')?.value?.stringValue ?? 'unknown';
          services.add(svc);
          for (const scope of (batch.scopeSpans ?? [])) {
            for (const sp of (scope.spans ?? [])) {
              const dur = (Number(sp.endTimeUnixNano) - Number(sp.startTimeUnixNano)) / 1e6;
              const status = sp.status?.code === 2 ? 'ERROR' : 'OK';
              if (status === 'ERROR') errorSpanCount++;
              slow.push({ service: svc, name: sp.name, durationMs: dur, status });
            }
          }
        }
      }
      slow.sort((a, b) => b.durationMs - a.durationMs);
      return { slow: slow.slice(0, limit), servicesInvolved: [...services], errorSpanCount };
    } catch (e) {
      this.logger.warn(`TraceQL failed for ${service}: ${(e as Error).message}`);
      return { slow: [], servicesInvolved: [], errorSpanCount: 0 };
    }
  }
}
