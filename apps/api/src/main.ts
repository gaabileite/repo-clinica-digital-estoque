import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { OutboxDispatcher } from './events/outbox-dispatcher.service';
import { APP_CONFIG, type AppConfig } from './config/app.config';
import { configureHttp } from './http-setup';
import { setupSwagger } from './openapi';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get<AppConfig>(APP_CONFIG);

  const swaggerEnabled = process.env.SWAGGER_ENABLED === 'true' || config.nodeEnv !== 'production';
  configureHttp(app, config, { swaggerEnabled });
  app.enableShutdownHooks();

  if (swaggerEnabled) setupSwagger(app);

  await app.listen(config.apiPort);
  if (config.outboxDispatchEnabled) app.get(OutboxDispatcher).start(config.outboxIntervalMs);
  console.log(`[api] ouvindo em ${config.apiBaseUrl}`);
  if (swaggerEnabled) console.log(`[api] Swagger em ${config.apiBaseUrl}/api/v1/docs`);
}

void bootstrap();
