import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { APP_CONFIG, loadAppConfig } from '../src/config/app.config';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * GET /dev/clinics contra o banco de verdade: a execução isolada do web monta a sessão de desenvolvimento com as
 * clínicas ativas do banco local. Só responde com DEV_AUTH_ENABLED=true. Roda só com TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('clínicas da sessão de desenvolvimento (e2e, banco real)', () => {
  let prisma: PrismaService;
  const apps: INestApplication[] = [];

  async function createApp(devAuthEnabled: boolean) {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue({ ...loadAppConfig({ NODE_ENV: 'test' }), devAuthEnabled })
      .compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    apps.push(app);
    prisma = moduleRef.get(PrismaService);
    return app;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    await createApp(true);
    await prisma.clinic.deleteMany({ where: { name: { startsWith: 'E2E Dev Clinics' } } });
    await prisma.clinic.createMany({
      data: [
        { name: 'E2E Dev Clinics Ativa', active: true },
        { name: 'E2E Dev Clinics Inativa', active: false },
      ],
    });
  });

  afterAll(async () => {
    await prisma.clinic.deleteMany({ where: { name: { startsWith: 'E2E Dev Clinics' } } });
    for (const app of apps) await app.close();
  });

  it('lista as clínicas ativas do banco, com id e nome, sem login', async () => {
    const res = await request(apps[0].getHttpServer()).get('/dev/clinics').expect(200);
    const names = (res.body as Array<{ id: string; name: string }>).map((c) => c.name);
    expect(names).toContain('E2E Dev Clinics Ativa');
    expect(names).not.toContain('E2E Dev Clinics Inativa');
    expect(Object.keys(res.body[0]).sort()).toEqual(['id', 'name']);
  });

  it('não existe sem DEV_AUTH_ENABLED (404), como em produção', async () => {
    const app = await createApp(false);
    await request(app.getHttpServer()).get('/dev/clinics').expect(404);
  });
});
