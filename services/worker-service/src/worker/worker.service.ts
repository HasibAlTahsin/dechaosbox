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

      await this.subscribeDeployCreated();
      await this.subscribeRollback();
      await this.subscribeDLQ();

    } catch (err) {
      this.logger.error('❌ NATS connection failed', err);
    }
  }

  async onModuleDestroy() {
    await this.nc?.close();
  }

  // ─── deploy.created subscriber ───
  private async subscribeDeployCreated() {
    const sub = this.nc.subscribe('deploy.created');
    this.logger.log('✅ Subscribed: deploy.created');

    (async () => {
      for await (const m of sub) {
        try {
          const event = this.codec.decode(m.data);
          this.logger.log(`📨 Deploy event: ${event.deploymentId}`);
          await this.processDeployment(event);
        } catch (err) {
          this.logger.error('❌ Deploy process failed', err);
          // DLQ এ পাঠাও
          await this.sendToDLQ('dlq.deploy', m.data);
        }
      }
    })();
  }

  // ─── deploy.rollback subscriber ───
  private async subscribeRollback() {
    const sub = this.nc.subscribe('deploy.rollback');
    this.logger.log('✅ Subscribed: deploy.rollback');

    (async () => {
      for await (const m of sub) {
        try {
          const event = this.codec.decode(m.data);
          this.logger.log(`⏪ Rollback event: ${event.deploymentId}`);
          await this.processRollback(event);
        } catch (err) {
          this.logger.error('❌ Rollback failed', err);
          await this.sendToDLQ('dlq.deploy', m.data);
        }
      }
    })();
  }

  // ─── DLQ monitor subscriber ───
  private async subscribeDLQ() {
    const sub = this.nc.subscribe('dlq.deploy');
    this.logger.log('✅ Subscribed: dlq.deploy (DLQ)');

    (async () => {
      for await (const m of sub) {
        try {
          const event = this.codec.decode(m.data);
          this.logger.error(`💀 DLQ message received: ${JSON.stringify(event)}`);
          // Alert পাঠানো যাবে এখানে (Slack, PagerDuty etc.)
        } catch (err) {
          this.logger.error('❌ DLQ processing failed', err);
        }
      }
    })();
  }

  // ─── DLQ publish ───
  private async sendToDLQ(subject: string, data: Uint8Array) {
    try {
      this.nc.publish(subject, data);
      this.logger.warn(`⚠️ Message sent to DLQ: ${subject}`);
    } catch (err) {
      this.logger.error('❌ DLQ publish failed', err);
    }
  }

  // ─── Deployment state machine ───
  private async processDeployment(event: any) {
    const { deploymentId } = event;

    await this.updateStatus(deploymentId, 'BUILDING', 'Starting build...');
    await this.sleep(3000);

    await this.updateStatus(deploymentId, 'DEPLOYING', 'Deploying to K8s...');
    await this.sleep(2000);

    await this.updateStatus(deploymentId, 'SUCCESS', 'Deployment successful! 🎉');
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
      this.logger.error(`❌ Status update failed: ${id}`, err);
    }
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }
}
