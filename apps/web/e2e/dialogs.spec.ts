import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Janelas que abrem no centro da tela (center-peek): ficam centralizadas, o fundo por trás fica escurecido e
 * desfocado, e abrem e fecham com animação (desligada com "reduzir movimento"). Também protege a ordem das camadas do
 * CSS: se o preflight voltar a valer mais que os utilitários, a margem automática some e a janela vai para o canto.
 */
// A configuração liga "reduzir movimento" para todos os testes; aqui o movimento volta, para testar as animações.
test.use({ reducedMotion: 'no-preference' });

async function openLots(page: Page) {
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
  return dialog;
}

/** Espera as animações da janela (e do fundo) terminarem. */
const settled = (dialog: Locator) =>
  dialog.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );

test('a janela de lotes abre no centro, com o fundo desfocado', async ({ page }) => {
  const dialog = await openLots(page);
  await settled(dialog);

  const backdrop = await dialog.evaluate((element) => getComputedStyle(element, '::backdrop').backdropFilter);
  expect(backdrop).toMatch(/blur\(\d+px\)/);

  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  const viewport = page.viewportSize()!;
  expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThan(2);
});

test('a janela abre e fecha com animação', async ({ page }) => {
  const dialog = await openLots(page);
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('estoque-peek-in');
  await settled(dialog);

  await page.getByRole('button', { name: 'Fechar lotes' }).click();
  // Durante a saída a janela continua na tela, marcada, com a animação de saída; depois sai.
  await expect(dialog).toHaveAttribute('data-closing', '');
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('estoque-peek-out');
  await expect(dialog).toBeHidden();
});

test('com "reduzir movimento" ligado, a janela abre e fecha sem animação', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const dialog = await openLots(page);
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('dialog[data-closing]')).toHaveCount(0);
});

test('o botão Cancelar dentro da janela fecha com a mesma animação do X', async ({ page }) => {
  await page.route('**/api/v1/me/permissions', (route) =>
    route.fulfill({ json: { profile: 'admin', permissions: ['stock:read', 'stock:catalog:write'], clinics: ['c1'] } }),
  );
  await page.route('**/api/v1/catalog/units', (route) => route.fulfill({ json: ['cx', 'un'] }));
  await page.route('**/api/v1/clinics/c1/item-categories', (route) =>
    route.fulfill({ json: { data: [{ id: 'cat', name: 'EPI', active: true, activeItemCount: 0 }] } }),
  );
  await page.route('**/api/v1/clinics/c1/items?*', (route) =>
    route.fulfill({ json: { data: [], page: { total: 0, nextCursor: null } } }),
  );

  await page.goto('/registrations');
  await page.getByRole('tab', { name: 'Categorias' }).click();
  const opener = page.getByRole('button', { name: 'Nova categoria', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await settled(dialog);

  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveAttribute('data-closing', '');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
