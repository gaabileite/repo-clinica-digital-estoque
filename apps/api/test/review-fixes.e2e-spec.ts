import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthContext } from '../src/access/auth-context';
import { TokenVerifier } from '../src/access/token-verifier';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Regras que a revisão de código fechou, contra o banco de verdade: usuário inativo no IAM, clínica inativa nas
 * saídas e ajustes, código do insumo sem diferença de maiúsculas, estorno em insumo inativo e lotes zerados (E-13).
 * Roda só com TEST_DATABASE_URL. Cria clínicas "E2E Review ..." e as remove no fim.
 */
const url = process.env.TEST_DATABASE_URL;
const civil = (days: number) => {
  const d = new Date(Date.now() + days * 864e5);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
};

describe.skipIf(!url)('review fixes (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let clinicId: string;
  let inactiveClinicId: string;
  const users: Record<string, AuthContext> = {};

  const get = (path: string, token = 'admin') =>
    request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const post = (path: string, body: object, token = 'admin') =>
    request(app.getHttpServer())
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send(body);

  async function cleanup() {
    const clinics = await prisma.clinic.findMany({
      where: { name: { startsWith: 'E2E Review' } },
      select: { id: true },
    });
    const clinicIds = clinics.map((c) => c.id);
    if (clinicIds.length) {
      await prisma.outboxEvent.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.alert.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.auditEntry.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.movement.deleteMany({ where: { clinicId: { in: clinicIds }, reversalOfId: { not: null } } });
      await prisma.movement.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.lot.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.item.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.itemCategory.deleteMany({ where: { clinicId: { in: clinicIds } } });
      await prisma.clinic.deleteMany({ where: { id: { in: clinicIds } } });
    }
    await prisma.idempotencyRecord.deleteMany({ where: { key: { startsWith: 'e2e-rv-' } } });
    await prisma.userCache.deleteMany({ where: { id: { startsWith: 'e2e-rv-' } } });
  }

  async function newItem(clinic: string, code: string, data: Record<string, unknown> = {}) {
    const category = await prisma.itemCategory.upsert({
      where: { clinicId_name: { clinicId: clinic, name: 'EPI' } },
      create: { clinicId: clinic, name: 'EPI' },
      update: {},
    });
    return prisma.item.create({
      data: { clinicId: clinic, code, name: `Insumo ${code}`, categoryId: category.id, unit: 'un', ...data },
    });
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({ verify: async (token: string) => users[token] })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    prisma = moduleRef.get(PrismaService);

    await cleanup();
    clinicId = (await prisma.clinic.create({ data: { name: 'E2E Review A' } })).id;
    inactiveClinicId = (await prisma.clinic.create({ data: { name: 'E2E Review Inativa', active: false } })).id;
    users.admin = { userId: 'e2e-rv-admin', profile: 'admin', clinicIds: [clinicId, inactiveClinicId] };
    users.gone = { userId: 'e2e-rv-gone', profile: 'admin', clinicIds: [clinicId] };
    users.unknown = { userId: 'e2e-rv-unknown', profile: 'admin', clinicIds: [clinicId] };
    await prisma.userCache.createMany({
      data: [
        { id: 'e2e-rv-admin', name: 'Ana Admin', profile: 'ADMIN' },
        { id: 'e2e-rv-gone', name: 'Gil Inativo', profile: 'ADMIN', active: false },
      ],
    });
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('refuses a user deactivated in the IAM with 403 USER_INACTIVE, and lets a user not yet cached through', async () => {
    const refused = await get(`/clinics/${clinicId}/balances`, 'gone').expect(403);
    expect(refused.body.code).toBe('USER_INACTIVE');
    await get(`/clinics/${clinicId}/balances`, 'unknown').expect(200);
    await get(`/clinics/${clinicId}/balances`).expect(200);
  });

  it('refuses withdrawals and adjustments in an inactive clinic with 409 CLINIC_INACTIVE, and changes no balance', async () => {
    const item = await newItem(inactiveClinicId, 'INS-9101');
    const lot = await prisma.lot.create({
      data: { clinicId: inactiveClinicId, itemId: item.id, lotCode: 'IN-1', expiresOn: civil(100), quantity: '5.000' },
    });

    const withdrawal = await post(`/clinics/${inactiveClinicId}/withdrawals`, {
      code: item.code,
      quantity: '1',
      kind: 'consumption',
    }).expect(409);
    expect(withdrawal.body.code).toBe('CLINIC_INACTIVE');
    const adjustment = await post(`/clinics/${inactiveClinicId}/lots/${lot.id}/adjustments`, {
      countedQuantity: '2',
      justification: 'contagem',
    }).expect(409);
    expect(adjustment.body.code).toBe('CLINIC_INACTIVE');

    expect((await prisma.lot.findUniqueOrThrow({ where: { id: lot.id } })).quantity.toFixed(3)).toBe('5.000');
    expect(await prisma.movement.count({ where: { lotId: lot.id } })).toBe(0);
  });

  it('finds the item by code ignoring case in the return and in the weekly consumption', async () => {
    const item = await newItem(clinicId, 'INS-9201');
    const lot = await prisma.lot.create({
      data: { clinicId, itemId: item.id, lotCode: 'RT-1', expiresOn: civil(100), quantity: '0.000' },
    });

    const returned = await post(`/clinics/${clinicId}/returns`, {
      code: 'ins-9201',
      quantity: '1',
      lotId: lot.id,
      returnedBy: 'Ana',
      note: '  sobrou  ',
    }).expect(201);
    expect(returned.body.lotQuantity).toBe('1');
    const movement = await prisma.movement.findUniqueOrThrow({ where: { id: returned.body.id } });
    expect(movement.reason).toBe('sobrou');

    const weekly = await get(`/clinics/${clinicId}/dashboard/weekly-consumption?itemCode=ins-9201`).expect(200);
    expect(weekly.body.item.code).toBe('INS-9201');
  });

  it('lists the emptied lots only with includeEmpty, after the lots with balance and never usable', async () => {
    const item = await newItem(clinicId, 'INS-9301');
    await prisma.lot.create({
      data: { clinicId, itemId: item.id, lotCode: 'E-FULL', expiresOn: civil(200), quantity: '3.000' },
    });
    await prisma.lot.create({
      data: { clinicId, itemId: item.id, lotCode: 'E-ZERO', expiresOn: civil(50), quantity: '0.000' },
    });

    const plain = await get(`/clinics/${clinicId}/items/${item.id}/lots`).expect(200);
    expect(plain.body.data.map((l: { lotCode: string }) => l.lotCode)).toEqual(['E-FULL']);

    const all = await get(`/clinics/${clinicId}/items/${item.id}/lots?includeEmpty=true`).expect(200);
    expect(
      all.body.data.map((l: { lotCode: string; usable: boolean; suggested: boolean }) => [
        l.lotCode,
        l.usable,
        l.suggested,
      ]),
    ).toEqual([
      ['E-FULL', true, true],
      ['E-ZERO', false, false],
    ]);
    await get(`/clinics/${clinicId}/items/${item.id}/lots?includeEmpty=sim`).expect(400);
  });

  it('refuses to reverse a withdrawal of an item deactivated afterwards (422 STOCK_ITEM_INACTIVE), and changes no balance', async () => {
    const item = await newItem(clinicId, 'INS-9401');
    const lot = await prisma.lot.create({
      data: { clinicId, itemId: item.id, lotCode: 'RV-1', expiresOn: civil(100), quantity: '5.000' },
    });
    const withdrawal = await post(`/clinics/${clinicId}/withdrawals`, {
      code: item.code,
      quantity: '2',
      kind: 'consumption',
    }).expect(201);
    await prisma.item.update({ where: { id: item.id }, data: { active: false } });

    const reversal = await post(`/clinics/${clinicId}/movements/${withdrawal.body.movements[0].id}/reversals`, {
      reason: 'engano',
    }).expect(422);
    expect(reversal.body.code).toBe('STOCK_ITEM_INACTIVE');
    expect((await prisma.lot.findUniqueOrThrow({ where: { id: lot.id } })).quantity.toFixed(3)).toBe('3.000');
  });
});
