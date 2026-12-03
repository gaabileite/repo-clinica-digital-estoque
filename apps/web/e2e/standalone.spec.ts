import { expect, test, type Page } from '@playwright/test';
import type { MePermissions } from '../src/lib/me-permissions';

/**
 * Execução isolada (main.tsx): o tema escolhido sobrevive ao recarregar, e a troca de perfil (que recarrega a
 * página) leva ao Painel só quando o novo perfil não acessa a tela atual. O seletor de perfil só existe no pnpm dev;
 * aqui a troca é simulada pela marca que ele grava antes de recarregar.
 */
const controller: MePermissions = { profile: 'budget-controller', permissions: ['stock:budget:read'], clinics: ['c1'] };
const warehouse: MePermissions = {
  profile: 'warehouse',
  permissions: ['stock:read', 'stock:withdraw'],
  clinics: ['c1'],
};

async function session(page: Page, me: MePermissions) {
  await page.route('**/api/v1/me/permissions', (route) => route.fulfill({ json: me }));
}
const afterProfileSwitch = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem('estoque-profile-switched', '1'));

test('o tema escolhido continua depois de recarregar a página', async ({ page }) => {
  await session(page, warehouse);
  await page.goto('/');
  await page.getByRole('button', { name: 'Alternar entre tema claro e escuro' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Alternar entre tema claro e escuro' })).toHaveText('Tema: escuro');
});

test('depois de trocar para um perfil sem acesso à tela atual, vai para a tela inicial dele', async ({ page }) => {
  await session(page, controller);
  await afterProfileSwitch(page);
  await page.goto('/movements');
  // O Painel do Controlador é a Visão orçamentária.
  await expect(page).toHaveURL(/\/budget$/);
  await expect(page.getByRole('heading', { name: 'Visão orçamentária' })).toBeVisible();
  await expect(page.getByText('Acesso restrito')).toHaveCount(0);
});

test('depois de trocar para um perfil com acesso à tela atual, continua nela', async ({ page }) => {
  await session(page, warehouse);
  await afterProfileSwitch(page);
  await page.goto('/movements');
  await expect(page.getByRole('heading', { name: 'Movimentações', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/movements$/);
});

test('sem troca de perfil, um endereço não permitido mostra "Acesso restrito"', async ({ page }) => {
  await session(page, controller);
  await page.goto('/movements');
  await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
  await expect(page).toHaveURL(/\/movements$/);
});

test('a página tem uma única cópia do app (uma consulta de permissões por carregamento)', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/me/permissions', (route) => {
    calls += 1;
    return route.fulfill({ json: warehouse });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
  await expect(page.locator('#root')).toHaveAttribute('data-mounted', 'true');
  expect(calls).toBe(1);
});
