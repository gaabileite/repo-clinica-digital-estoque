import { expect, test } from '@playwright/test';

/**
 * Janelas que abrem no centro da tela (center-peek): ficam centralizadas e o fundo por trás fica escurecido e
 * desfocado. Também protege a ordem das camadas do CSS: se o preflight voltar a valer mais que os utilitários, a
 * margem automática some e a janela vai para o canto.
 */
test('a janela de lotes abre no centro, com o fundo desfocado', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.route('**/api/v1/me/permissions', (route) =>
    route.fulfill({ json: { profile: 'warehouse', permissions: ['stock:read'], clinics: ['c1'] } }),
  );
  await page.route('**/api/v1/clinics/c1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/lots'))
      return route.fulfill({
        json: {
          data: [
            {
              id: 'l1',
              lotCode: 'L-01',
              quantity: '5',
              expiresOn: '2027-05-01',
              usable: true,
              suggested: true,
              status: 'valid',
            },
          ],
        },
      });
    if (url.includes('/balances'))
      return route.fulfill({
        json: {
          data: [
            {
              itemId: 'i1',
              code: 'INS-1',
              name: 'Luva de procedimento',
              unit: 'cx',
              balance: '5',
              usableBalance: '5',
              criticalLevel: 3,
              situation: 'adequate',
              nearestExpiry: '2027-05-01',
              expiryStatus: 'valid',
              coverageDays: 40,
              lotControl: true,
              temperatureLog: false,
              category: { id: 'c', name: 'EPI' },
            },
          ],
          page: { nextCursor: null, total: 1 },
        },
      });
    return route.fulfill({ json: { data: [] } });
  });

  await page.goto('/stock');
  await page.getByRole('button', { name: 'Ver lotes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lotes de Luva de procedimento' });
  await expect(dialog).toBeVisible();

  const backdrop = await dialog.evaluate((element) => getComputedStyle(element, '::backdrop').backdropFilter);
  expect(backdrop).toMatch(/blur\(\d+px\)/);

  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  const viewport = page.viewportSize()!;
  expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThan(2);
});
