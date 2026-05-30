import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { connect, NatsConnection, JSONCodec } from 'nats';

@Injectable()
export class WorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkerService.name);
  private nc!: NatsConnection;
  private codec = JSONCodec<any>();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    try {
      this.nc = await connect({
        servers: process.env.NATS_URL || 'nats://localhost:4222',
      });
      this.logger.log('✅ NATS connected');

      // Core NATS subscribe (JetStream optional)
      const sub = this.nc.subscribe('deploy.created');
      this.consume(sub);

      // Rollback subscriber
      const rollbackSub = this.nc.subscribe('deploy.rollback');
      this.consumeRollback(rollbackSub);

      this.logger.log('✅ Worker subscribed to deploy.created + deploy.rollback');
    } catch (err) {
      this.logger.error('❌ NATS connection failed', err);
    }
  }

  async onModuleDestroy() {
    await this.nc?.close();
  }

  private async consume(sub: any) {
    for await (const m of sub) {
      try {
        const event = this.codec.decode(m.data);
        this.logger.log(`📨 Received deploy event: ${event.deploymentId}`);
        await this.processDeployment(event);
      } catch (err) {
        this.logger.error('❌ Process failed', err);
      }
    }
  }

  private async consumeRollback(sub: any) {
    for await (const m of sub) {
      try {
        const event = this.codec.decode(m.data);
        this.logger.log(`⏪ Received rollback event: ${event.deploymentId}`);
        await this.processRollback(event);
      } catch (err) {
        this.logger.error('❌ Rollback process failed', err);
      }
    }
  }

  private async processDeployment(event: any) {
    const { deploymentId } = event;

    await this.updateStatus(deploymentId, 'BUILDING', 'Starting build...');
    await this.sleep(3000); // Real: Docker image build via dockerode

    await this.updateStatus(deploymentId, 'DEPLOYING', 'Deploying to K8s...');
    await this.sleep(2000);

    await this.updateStatus(
      deploymentId,
      'SUCCESS',
      'Deployment successful! 🎉',
    );
  }

  private async processRollback(event: any) {
    const { deploymentId } = event;
    await this.updateStatus(deploymentId, 'ROLLED_BACK', 'Rollback complete.');
  }

  private async updateStatus(id: string, status: any, log: string) {
    try {
      await this.prisma.deployment.update({
        where: { id },
        data: {
          status,
          buildLog: log,
          deployedAt: status === 'SUCCESS' ? new Date() : undefined,
        },
      });
      this.logger.log(`📦 ${id} → ${status}`);
    } catch (err) {
      this.logger.error(`❌ Failed to update deployment ${id}`, err);
    }
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }
}
