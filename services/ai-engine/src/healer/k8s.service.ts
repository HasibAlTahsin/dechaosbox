import { Injectable, Logger } from '@nestjs/common';
import * as k8s from '@kubernetes/client-node';

@Injectable()
export class K8sService {
  private readonly logger = new Logger(K8sService.name);
  private appsApi: k8s.AppsV1Api;
  private readonly namespace = 'production';

  constructor() {
    const kc = new k8s.KubeConfig();
    kc.loadFromCluster(); // pod-এর ভেতর থেকে in-cluster config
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
}
