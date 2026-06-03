import { Injectable, Logger } from '@nestjs/common';
import * as k8s from '@kubernetes/client-node';

@Injectable()
export class K8sService {
  private readonly logger = new Logger(K8sService.name);
  private appsApi: k8s.AppsV1Api;
  private readonly namespace = 'production';

  constructor() {
    const kc = new k8s.KubeConfig();
    kc.loadFromCluster();
    this.appsApi = kc.makeApiClient(k8s.AppsV1Api);
  }

  async scaleDeployment(name: string, replicas: number): Promise<boolean> {
    try {
      const patch = [{ op: 'replace', path: '/spec/replicas', value: replicas }];
      await this.appsApi.patchNamespacedDeploymentScale(
        { name, namespace: this.namespace, body: patch },
      );
      this.logger.log(`✅ Scaled ${name} → ${replicas} replicas`);
      return true;
    } catch (e: any) {
      this.logger.error(`Scale failed for ${name}: ${e?.message || e}`);
      return false;
    }
  }

  async getReplicas(name: string): Promise<number> {
    try {
      const res = await this.appsApi.readNamespacedDeployment({ name, namespace: this.namespace });
      return res.spec?.replicas || 0;
    } catch {
      return 0;
    }
  }

  // Rollback: rolling restart — problematic pod গুলো fresh re-create করে
  // (kubectl rollout restart-এর সমতুল্য — template annotation patch)
  async rolloutRestart(name: string): Promise<boolean> {
    try {
      const patch = [
        {
          op: 'add',
          path: '/spec/template/metadata/annotations/ai-engine.dechaosbox~1restartedAt',
          value: new Date().toISOString(),
        },
      ];
      await this.appsApi.patchNamespacedDeployment({
        name,
        namespace: this.namespace,
        body: patch,
      });
      this.logger.warn(`🔄 Rollout restart triggered for ${name} (AI recovery)`);
      return true;
    } catch (e: any) {
      // annotations object না থাকলে — replace দিয়ে চেষ্টা
      try {
        const patch2 = [
          {
            op: 'add',
            path: '/spec/template/metadata/annotations',
            value: { 'ai-engine.dechaosbox/restartedAt': new Date().toISOString() },
          },
        ];
        await this.appsApi.patchNamespacedDeployment({
          name,
          namespace: this.namespace,
          body: patch2,
        });
        this.logger.warn(`🔄 Rollout restart triggered for ${name} (AI recovery)`);
        return true;
      } catch (e2: any) {
        this.logger.error(`Rollout restart failed for ${name}: ${e2?.message || e2}`);
        return false;
      }
    }
  }
}
