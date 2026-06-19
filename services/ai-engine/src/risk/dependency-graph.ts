import { Injectable, Logger } from '@nestjs/common';

/** Directed edges: A → B means "A calls B" (B is downstream of A). */
@Injectable()
export class DependencyGraph {
  private readonly logger = new Logger(DependencyGraph.name);

  private dependedOnBy = new Map<string, Set<string>>();
  private dependsOn = new Map<string, Set<string>>();

  constructor() { this.loadStatic(); }

  private loadStatic() {
    const edges: Array<[string, string]> = [
      ['api-gateway', 'auth-service'],
      ['api-gateway', 'project-service'],
      ['api-gateway', 'deploy-service'],
      ['project-service', 'worker-service'],
      ['deploy-service', 'worker-service'],
    ];
    for (const [from, to] of edges) this.addEdge(from, to);
  }

  addEdge(from: string, to: string) {
    if (!this.dependsOn.has(from)) this.dependsOn.set(from, new Set());
    if (!this.dependedOnBy.has(to)) this.dependedOnBy.set(to, new Set());
    this.dependsOn.get(from)!.add(to);
    this.dependedOnBy.get(to)!.add(from);
    if (!this.dependedOnBy.has(from)) this.dependedOnBy.set(from, new Set());
    if (!this.dependsOn.has(to)) this.dependsOn.set(to, new Set());
  }

  allServices(): string[] {
    return [...new Set([...this.dependsOn.keys(), ...this.dependedOnBy.keys()])];
  }

  /** BFS over dependedOnBy edges → transitive upstream dependents. */
  transitiveDependents(service: string, maxDepth = 6): Set<string> {
    const visited = new Set<string>();
    const queue: Array<[string, number]> = [[service, 0]];
    while (queue.length) {
      const [cur, depth] = queue.shift()!;
      if (depth >= maxDepth) continue;
      for (const up of (this.dependedOnBy.get(cur) ?? [])) {
        if (!visited.has(up)) { visited.add(up); queue.push([up, depth + 1]); }
      }
    }
    return visited;
  }

  /** Normalized blast radius B = N_affected / N_total */
  blastRadius(service: string): number {
    const total = this.allServices().length || 1;
    const affected = this.transitiveDependents(service).size + 1;
    return Math.min(1, affected / total);
  }

  /** Rebuild edges from Tempo service-graph metrics in Prometheus. */
  async rebuildFromTempo(promBase = process.env.PROMETHEUS_URL ?? 'http://prometheus:9090') {
    try {
      const q = 'sum by (client, server) (rate(traces_service_graph_request_total[10m]))';
      const res = await fetch(`${promBase}/api/v1/query?query=${encodeURIComponent(q)}`);
      const json: any = await res.json();
      const results = json?.data?.result ?? [];
      if (results.length === 0) return;
      this.dependsOn.clear(); this.dependedOnBy.clear();
      for (const r of results) {
        const client = r.metric?.client, server = r.metric?.server;
        if (client && server && client !== server) this.addEdge(client, server);
      }
      this.logger.log(`Dependency graph rebuilt from Tempo: ${this.allServices().length} nodes`);
    } catch (e) {
      this.logger.warn(`Tempo graph rebuild failed, keeping static: ${(e as Error).message}`);
    }
  }
}
