import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('project-service');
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
    .setTitle('Project Service API')
    .setDescription('dechaosbox Project Service endpoints')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDoc, { customSiteTitle: 'Project Service Docs' });
  logger.log(`📚 Swagger → http://localhost:${process.env.PORT ?? 3002}/api/docs`);
  const port = process.env.PORT ?? 3002;
  await app.listen(port, '0.0.0.0');
  logger.log(`🗂️ Project Service → http://localhost:${port}`);
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
