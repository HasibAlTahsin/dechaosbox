import './tracing';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = process.env.PORT || 3006;
  await app.listen(port);
  const logger = new Logger('ai-engine');
  logger.log(`🤖 AI Engine → http://localhost:${port}`);
  logger.log('🔍 Anomaly detection active (every 30s)');
}
bootstrap();
