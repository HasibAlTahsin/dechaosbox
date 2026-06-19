import './tracing';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('auth-service');
  // Config validation — required env check
  const requiredEnv = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'DATABASE_URL'];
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
    .setTitle('Auth Service API')
    .setDescription('dechaosbox Auth Service endpoints')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDoc, { customSiteTitle: 'Auth Service Docs' });
  logger.log(`📚 Swagger → http://localhost:${process.env.PORT ?? 3001}/api/docs`);
  const port = process.env.PORT ?? 3001;
  await app.listen(port, '0.0.0.0');
  logger.log(`🔐 Auth Service → http://localhost:${port}`);
  logger.log(`📊 Metrics → http://localhost:${port}/metrics`);
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
