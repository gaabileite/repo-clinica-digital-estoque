import { expect, test, type Page } from '@playwright/test';

/**
 * Campo do código do insumo (Saídas, Devolução, Entradas): mostra a lista dos códigos cadastrados, filtrada pelo que
 * se digita, com 40 px de altura (um código por vez). Os insumos vêm de uma consulta só; antes, cada letra consultava
 * a API e um bloco de "Consultando insumo..." empurrava o formulário.
 */
const catalog = [
  ['EPI-0001', 'Avental descartável', true],
  ['INS-0001', 'Luva de procedimento M', true],
  ['INS-0002', 'Seringa 5 ml', true],
  ['INS-0010', 'Álcool 70%', true],
  ['INS-0011', 'Máscara cirúrgica', false],
].map(([code, name, active], index) => ({
  id: `item-${index}`,
  code,
  name,
  active,
  unit: 'cx',
  categoryId: 'cat',
  tracksLotAndExpiry: false,
  expiryAlertLeadDays: 30,
  recordsTemperature: false,
  temperatureRange: null,
  estimatedLeadTimeDays: 7,
  version: 1,
}));

async function openWithdrawals(page: Page) {
  const itemRequests: string[] = [];
  await page.route('**/api/v1/me/permissions', (route) =>
    route.fulfill({ json: { profile: 'warehouse', permissions: ['stock:read', 'stock:withdraw'], clinics: ['c1'] } }),
  );
  await page.route('**/api/v1/clinics/c1/**', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/clinics/c1/items?*', (route) => {
    itemRequests.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { data: catalog, page: { total: catalog.length, nextCursor: null } } });
  });
  await page.goto('/withdrawals');
  const field = page.getByRole('combobox', { name: 'Código do insumo' });
  await expect(field).toBeVisible();
  return { field, itemRequests };
}

test('digitar o código filtra a lista dos códigos cadastrados, sem consultar a API a cada letra', async ({ page }) => {
  const { field, itemRequests } = await openWithdrawals(page);
  const list = page.getByRole('listbox', { name: 'Códigos cadastrados' });

  await field.click();
  await expect(list.getByRole('option')).toHaveCount(5);
  expect((await list.boundingBox())!.height).toBe(40);

  await field.pressSequentially('ins-001');
  await expect(list.getByRole('option')).toHaveText(['INS-0010Álcool 70%', 'INS-0011Máscara cirúrgica · inativo']);
  // A lista começa no primeiro resultado.
  expect(await list.evaluate((element) => element.scrollTop)).toBe(0);
  expect(itemRequests).toEqual(['?active=all&limit=200']);
});

test('escolhe o código pelo teclado ou pelo clique, e o insumo aparece abaixo do campo', async ({ page }) => {
  const { field } = await openWithdrawals(page);

  await field.fill('INS-000');
  await field.press('ArrowDown');
  await field.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-activedescendant', /.+/);
  await field.press('Enter');
  await expect(field).toHaveValue('INS-0002');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Seringa 5 ml · cx' })).toBeVisible();

  await field.fill('luva');
  await page.getByRole('option', { name: /INS-0001/ }).click();
  await expect(field).toHaveValue('INS-0001');
  await expect(field).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Luva de procedimento M · cx' })).toBeVisible();

  await field.press('Escape');
  await field.fill('INS');
  await expect(page.getByRole('listbox')).toBeVisible();
  await field.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
});

test('avisa um código que não está cadastrado', async ({ page }) => {
  const { field } = await openWithdrawals(page);

  await field.fill('INS-9');
  await expect(page.getByText('Nenhum insumo cadastrado com o código INS-9.')).toBeVisible();

  // Enquanto ainda há códigos que combinam, o aviso só aparece ao sair do campo.
  await field.fill('INS-00');
  await expect(page.getByText(/Nenhum insumo cadastrado/)).toBeHidden();
  await field.blur();
  await expect(page.getByText('Nenhum insumo cadastrado com o código INS-00.')).toBeVisible();
});
