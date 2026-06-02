import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnomalyDetectorService } from './detector/anomaly-detector.service';
import { HealerService } from './healer/healer.service';
import { K8sService } from './healer/k8s.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
  ],
  controllers: [AppController],
  providers: [AppService, AnomalyDetectorService, HealerService, K8sService],
})
export class AppModule {}
