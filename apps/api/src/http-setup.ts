import { ValidationPipe, type INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import type { AppConfig } from './config/app.config';

/**
 * Configuração HTTP da API, num lugar só para o main.ts e os testes usarem a mesma: prefixo das rotas, cabeçalhos
 * de segurança, validação dos corpos e CORS para o shell.
 */
export function configureHttp(
  app: INestApplication,
  config: AppConfig,
  { swaggerEnabled }: { swaggerEnabled: boolean },
) {
  // O shell encaminha /api/v1/supplies para o módulo (o gateway da plataforma publica o módulo como /stock/v1, ver
  // contrato 0.12).
  // Sintaxe do path-to-regexp 8 (Express 5): `{*path}` casa qualquer resto do caminho; `(.*)` é a sintaxe antiga.
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/{*path}'] });

  // Cabeçalhos de segurança (nosniff, frameguard, sem X-Powered-By...). A página do Swagger usa scripts e estilos
  // embutidos, então a CSP só vale quando ele está desligado (o padrão em produção). HSTS fica com o gateway (RNF-04).
  app.use(helmet({ contentSecurityPolicy: swaggerEnabled ? false : undefined, strictTransportSecurity: false }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.enableCors({
    origin: [new URL(config.shellBaseUrl).origin, new URL(config.webBaseUrl).origin],
    credentials: true,
    exposedHeaders: ['ETag', 'X-Request-Id'],
  });
}
