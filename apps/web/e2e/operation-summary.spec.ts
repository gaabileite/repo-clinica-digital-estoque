import { expect, test, type Page } from '@playwright/test';

/**
 * Resumo do insumo nas operações (Saídas e Devolução): em telas largas ocupa a coluna ao lado do formulário (antes,
 * o formulário tinha largura fixa e sobrava uma coluna em branco); no celular, fica entre os campos e o botão de
 * confirmar. Mostra unidade, saldo utilizável, lotes e, em Saídas, de quais lotes a saída sai.
 */
const item = {
  id: 'i1',
  code: 'INS-0001',
  name: 'Luva de procedimento M',
  unit: 'cx',
  active: true,
  categoryId: 'c',
  tracksLotAndExpiry: true,
  expiryAlertLeadDays: 30,
  recordsTemperature: false,
  temperatureRange: null,
  estimatedLeadTimeDays: 7,
  version: 1,
};
const lots = [
  {
    id: 'l1',
    lotCode: 'LT-01',
    expiresOn: '2027-01-31',
    quantity: '12',
    usable: true,
    suggested: true,
    status: 'valid',
  },
  {
    id: 'l2',
    lotCode: 'LT-02',
    expiresOn: '2027-06-30',
    quantity: '30',
    usable: true,
    suggested: false,
    status: 'valid',
  },
];

async function open(page: Page, screen: 'withdrawals' | 'returns') {
  await page.route('**/api/v1/me/permissions', (route) =>
    route.fulfill({ json: { profile: 'warehouse', permissions: ['stock:read', 'stock:withdraw'], clinics: ['c1'] } }),
  );
  await page.route('**/api/v1/clinics/c1/**', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/clinics/c1/items?*', (route) =>
    route.fulfill({ json: { data: [item], page: { total: 1, nextCursor: null } } }),
  );
  await page.route('**/api/v1/clinics/c1/items/i1/lots*', (route) => route.fulfill({ json: { data: lots } }));
  await page.route('**/api/v1/clinics/c1/items/i1/availability*', (route) =>
    route.fulfill({
      json: {
        requestedQuantity: '15',
        usableBalance: '42',
        expiredQuantity: '0',
        available: true,
        shortfall: '0',
        suggestedLot: null,
        notNearest: false,
        allocations: [
          { lotId: 'l1', lotCode: 'LT-01', quantity: '12' },
          { lotId: 'l2', lotCode: 'LT-02', quantity: '3' },
        ],
        warnings: [],
      },
    }),
  );
  await page.goto('/' + screen);
  await expect(page.getByRole('combobox', { name: 'Código do insumo' })).toBeVisible();
}

test('em tela larga, o resumo ocupa a coluna ao lado do formulário', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, 'withdrawals');
  await expect(page.getByText('Escolha um insumo para ver aqui o saldo e os lotes.')).toBeVisible();

  await page.getByRole('combobox', { name: 'Código do insumo' }).fill('INS-0001');
  await page.getByLabel('Quantidade').fill('15');
  const summary = page.getByRole('region', { name: 'Resumo de Luva de procedimento M' });
  await expect(summary.getByText('42 cx')).toBeVisible();
  await expect(summary.getByRole('row', { name: /LT-01\s?\(FEFO\) 31\/01\/2027 12/ })).toBeVisible();
  await expect(summary.getByRole('row', { name: 'LT-02 3 cx' })).toBeVisible();

  const fields = (await page.locator('form fieldset').boundingBox())!;
  const aside = (await summary.boundingBox())!;
  expect(aside.x).toBeGreaterThan(fields.x + fields.width);
  expect(Math.abs(aside.y - fields.y)).toBeLessThan(2);
  // O formulário e o resumo juntos ocupam a largura toda do conteúdo: nada de coluna em branco.
  const nav = (await page.getByRole('navigation', { name: 'Seções de Estoque e insumos' }).boundingBox())!;
  expect(Math.abs(aside.x + aside.width - (nav.x + nav.width))).toBeLessThan(2);
});

test('no celular, o resumo fica entre os campos e o botão de confirmar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'returns');
  await page.getByRole('combobox', { name: 'Código do insumo' }).fill('INS-0001');

  const fields = (await page.locator('form fieldset').boundingBox())!;
  const summary = (await page.getByRole('region', { name: 'Resumo de Luva de procedimento M' }).boundingBox())!;
  const confirm = (await page.getByRole('button', { name: 'Confirmar devolução' }).boundingBox())!;
  expect(summary.y).toBeGreaterThan(fields.y + fields.height);
  expect(confirm.y).toBeGreaterThan(summary.y + summary.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
