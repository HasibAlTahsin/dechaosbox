import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('worker-service');
  const app = await NestFactory.create(AppModule);

  const port = process.env.PORT ?? 3004;
  await app.listen(port, '0.0.0.0');
  logger.log(`⚙️ Worker Service → http://localhost:${port}`);
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
