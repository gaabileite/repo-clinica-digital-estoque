import type { LoggerService } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { loadAppConfig } from '../src/config/app.config';
import { configureHttp } from '../src/http-setup';
import { PrismaService } from '../src/prisma/prisma.service';

/** A configuração HTTP de produção (main.ts) sobre um banco simulado: cabeçalhos de segurança, CORS e prefixo. */
/** Avisos que o Nest registrou ao subir a aplicação (ex.: rota com sintaxe antiga do path-to-regexp). */
const warnings: string[] = [];
const recordingLogger: LoggerService = {
  log: () => undefined,
  error: () => undefined,
  warn: (message: unknown) => void warnings.push(String(message)),
};

async function createApp(swaggerEnabled: boolean) {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ rolePermission: { findMany: async () => [] }, userCache: { findUnique: async () => null } })
    .compile();
  const app = moduleRef.createNestApplication({ logger: recordingLogger });
  const config = loadAppConfig({ NODE_ENV: 'test', SHELL_BASE_URL: 'http://localhost:5173', WEB_PORT: '5175' });
  configureHttp(app, config, { swaggerEnabled });
  await app.init();
  return app;
}

describe('configuração HTTP (e2e)', () => {
  it('manda os cabeçalhos de segurança e esconde o X-Powered-By', async () => {
    const app = await createApp(false);
    const res = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    // HSTS é do gateway da plataforma (RNF-04), não do módulo.
    expect(res.headers['strict-transport-security']).toBeUndefined();
    await app.close();
  });

  it('desliga só a CSP quando o Swagger está ligado (a página dele usa scripts embutidos)', async () => {
    const app = await createApp(true);
    const res = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(res.headers['content-security-policy']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    await app.close();
  });

  it('libera o CORS para o shell e não para outra origem, e aplica o prefixo /api/v1', async () => {
    const app = await createApp(false);
    const shell = await request(app.getHttpServer()).get('/health/live').set('Origin', 'http://localhost:5173');
    expect(shell.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const other = await request(app.getHttpServer()).get('/health/live').set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
    await request(app.getHttpServer()).get('/api/v1/clinics/x/items').expect(401);
    await request(app.getHttpServer()).get('/clinics/x/items').expect(404);
    await app.close();
  });

  it('marca toda resposta com X-Request-Id, dentro e fora do prefixo, e propaga o recebido', async () => {
    const app = await createApp(false);
    const health = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(health.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const business = await request(app.getHttpServer()).get('/api/v1/clinics/x/items').expect(401);
    expect(business.headers['x-request-id']).toBeTruthy();
    const sent = await request(app.getHttpServer()).get('/health/live').set('X-Request-Id', 'req-123');
    expect(sent.headers['x-request-id']).toBe('req-123');
    // As rotas de saúde ficam fora do prefixo /api/v1.
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(404);
    await app.close();
  });

  it('sobe sem avisos de rota com a sintaxe antiga do path-to-regexp', async () => {
    warnings.length = 0;
    const app = await createApp(false);
    expect(warnings.filter((w) => w.includes('Unsupported route path'))).toEqual([]);
    await app.close();
  });
});
