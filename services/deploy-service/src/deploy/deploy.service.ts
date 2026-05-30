import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { connect, NatsConnection, JSONCodec } from 'nats';

@Injectable()
export class DeployService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeployService.name);
  private nc!: NatsConnection;
  private codec = JSONCodec<any>();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    try {
      this.nc = await connect({
        servers: process.env.NATS_URL || 'nats://localhost:4222',
      });
      this.logger.log('✅ NATS connected');
    } catch (err) {
      this.logger.error('❌ NATS connection failed', err);
    }
  }

  async onModuleDestroy() {
    await this.nc?.close();
  }

  async triggerDeploy(
    projectId: string,
    orgId: string,
    branch = 'main',
    commitSha?: string,
  ) {
    const deployment = await this.prisma.withRLS(orgId, (tx: any) =>
      tx.deployment.create({
        data: {
          projectId,
          orgId,
          version: `v${Date.now()}`,
          branch,
          commitSha,
          status: 'PENDING',
        },
      }),
    ) as any;

    this.nc.publish(
      'deploy.created',
      this.codec.encode({
        deploymentId: deployment.id,
        projectId,
        orgId,
        branch,
        commitSha,
        timestamp: new Date().toISOString(),
      }),
    );

    this.logger.log(`🚀 Deploy triggered: ${deployment.id}`);
    return deployment;
  }

  async status(deploymentId: string, orgId: string) {
    return this.prisma.withRLS(orgId, (tx: any) =>
      tx.deployment.findFirst({
        where: { id: deploymentId },
        select: {
          id: true,
          status: true,
          buildLog: true,
          version: true,
          updatedAt: true,
        },
      }),
    );
  }

  async rollback(deploymentId: string, orgId: string) {
    await this.prisma.withRLS(orgId, (tx: any) =>
      tx.deployment.update({
        where: { id: deploymentId },
        data: { status: 'ROLLED_BACK' },
      }),
    );

    this.nc.publish(
      'deploy.rollback',
      this.codec.encode({ deploymentId, orgId }),
    );

    this.logger.log(`⏪ Rollback initiated: ${deploymentId}`);
    return { message: 'Rollback initiated' };
  }

  async listByProject(projectId: string, orgId: string) {
    return this.prisma.withRLS(orgId, (tx: any) =>
      tx.deployment.findMany({
        where: { projectId, orgId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          status: true,
          version: true,
          branch: true,
          commitSha: true,
          createdAt: true,
          deployedAt: true,
        },
      }),
    );
  }
}
