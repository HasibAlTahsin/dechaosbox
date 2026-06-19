import './tracing';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('deploy-service');
  // Config validation — required env check
  const requiredEnv = ['DATABASE_URL', 'NATS_URL'];
  const missing = requiredEnv.filter((e) => !process.env[e]);
  if (missing.length > 0) {
    logger.error(`Missing required env: ${missing.join(', ')}`);
    process.exit(1);
  }

  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1', { exclude: ['metrics'] });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.enableCors({ origin: '*', credentials: true });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Deploy Service API')
    .setDescription('dechaosbox Deploy Service endpoints')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDoc, { customSiteTitle: 'Deploy Service Docs' });
  logger.log(`📚 Swagger → http://localhost:${process.env.PORT ?? 3003}/api/docs`);
  const port = process.env.PORT ?? 3003;
  await app.listen(port, '0.0.0.0');
  logger.log(`🚀 Deploy Service → http://localhost:${port}`);
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
