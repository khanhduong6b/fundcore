import 'reflect-metadata';
import { join } from 'node:path';
import { loadConfig } from '@fundcore/core';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureViews } from './views';

async function bootstrap(): Promise<void> {
  const cfg = loadConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureViews(app);
  app.useStaticAssets(join(__dirname, '..', 'public'), { prefix: '/static/' });
  app.enableShutdownHooks();
  await app.listen(cfg.PORT);
  Logger.log(`fundcore api: http://localhost:${cfg.PORT}`, 'Bootstrap');
}

void bootstrap();
