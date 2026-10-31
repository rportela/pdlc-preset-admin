// REF-1..4: the screens, through roles and accessible names only, so any presentation layer passes.
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

const run = Math.random().toString(36).slice(2, 8);
const unique = (label: string) => `${label} ${run}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

async function createItem(request: APIRequestContext, name: string) {
  const res = await request.post('/api/items', { data: { name } });
  expect(res.status(), await res.text()).toBe(201);
  return res.json() as Promise<{ id: string; name: string }>;
}

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Buscar' }).or(page.getByRole('textbox', { name: 'Buscar' }));

async function search(page: Page, term: string) {
  await page.goto('/items');
  await searchBox(page).fill(term);
  await searchBox(page).press('Enter');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === term);
}

test('REF-1 Busca na lista [nome do item em minúsculas]', async ({ page, request }) => {
  const item = await createItem(request, unique('Alfa'));
  const other = await createItem(request, unique('Beta'));
  await search(page, item.name.toLowerCase());
  await expect(page.getByRole('link', { name: item.name })).toBeVisible();
  await expect(page.getByRole('link', { name: other.name })).toHaveCount(0);
});

test('REF-1 Busca na lista [termo inexistente]', async ({ page }) => {
  await search(page, `inexistente-${run}`);
  await expect(page.getByText('Nenhum item encontrado')).toBeVisible();
});

test('REF-1 Filtro mantido ao recarregar', async ({ page, request }) => {
  const item = await createItem(request, unique('Gama'));
  await search(page, item.name);
  await page.reload();
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === item.name);
  await expect(searchBox(page)).toHaveValue(item.name);
  await expect(page.getByRole('link', { name: item.name })).toBeVisible();
});

test('REF-2 Detalhe a partir da lista', async ({ page, request }) => {
  const item = await createItem(request, unique('Delta'));
  await search(page, item.name);
  await page.getByRole('link', { name: item.name }).click();
  await expect(page.getByRole('heading', { name: item.name })).toBeVisible();
});

test('REF-2 Item inexistente', async ({ page }) => {
  await page.goto(`/items/inexistente-${run}`);
  await expect(page.getByText('Item não encontrado')).toBeVisible();
});

const names: Record<string, string> = { vazio: '', 'só espaços': '   ', '121 caracteres': 'n'.repeat(121) };
const messages: Record<string, string> = { vazio: 'Informe o nome', 'só espaços': 'Informe o nome', '121 caracteres': 'Nome muito longo' };

for (const label of Object.keys(names)) {
  test(`REF-3 Validação do nome [${label}]`, async ({ page }) => {
    await page.goto('/items/new');
    await page.getByRole('textbox', { name: 'Nome' }).fill(names[label]!);
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByText(messages[label]!)).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === '/items/new');
  });
}

test('REF-3 Criação com nome', async ({ page }) => {
  const name = unique('Épsilon');
  await page.goto('/items/new');
  await page.getByRole('textbox', { name: 'Nome' }).fill(name);
  await page.getByRole('button', { name: 'Criar' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page).toHaveURL((url) => /^\/items\/[^/]+$/.test(url.pathname) && url.pathname !== '/items/new');
});

test('REF-4 Erro ao carregar a lista', async ({ page }) => {
  await page.goto('/items?fail=1');
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível carregar os itens' })).toBeVisible();
});
