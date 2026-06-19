import './tracing';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('worker-service');
  // Config validation — required env check
  const requiredEnv = ['DATABASE_URL', 'NATS_URL'];
  const missing = requiredEnv.filter((e) => !process.env[e]);
  if (missing.length > 0) {
    logger.error(`Missing required env: ${missing.join(', ')}`);
    process.exit(1);
  }

  const app = await NestFactory.create(AppModule);

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Worker Service API')
    .setDescription('dechaosbox Worker Service endpoints')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDoc, { customSiteTitle: 'Worker Service Docs' });
  logger.log(`📚 Swagger → http://localhost:${process.env.PORT ?? 3004}/api/docs`);
  const port = process.env.PORT ?? 3004;
  await app.listen(port, '0.0.0.0');
  logger.log(`⚙️ Worker Service → http://localhost:${port}`);
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
