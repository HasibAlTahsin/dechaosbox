import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class LokiClient {
  private readonly logger = new Logger(LokiClient.name);
  private readonly base = process.env.LOKI_URL ?? 'http://loki:3100';

  async queryErrors(service: string, fromMs: number, toMs: number, limit = 80): Promise<string[]> {
    const query = `{namespace="production",app="${service}"} `
                + `|~ "(?i)(error|exception|failed|panic|fatal|timeout)"`;
    const params = new URLSearchParams({
      query,
      start: String(fromMs * 1_000_000),  // Loki wants nanoseconds
      end: String(toMs * 1_000_000),
      limit: String(limit),
      direction: 'backward',
    });
    try {
      const res = await fetch(`${this.base}/loki/api/v1/query_range?${params}`);
      const json: any = await res.json();
      const streams = json?.data?.result ?? [];
      const lines: string[] = [];
      for (const s of streams) for (const [, msg] of (s.values ?? [])) lines.push(msg);
      return lines.slice(0, limit);
    } catch (e) {
      this.logger.warn(`LogQL failed for ${service}: ${(e as Error).message}`);
      return [];
    }
  }
}
