// REF-5: the API contract (kit/reference-app/openapi.json), through the HTTP client only.
import { type APIRequestContext, type APIResponse, expect, test } from '@playwright/test';

type Body = Record<string, any>;
const run = Math.random().toString(36).slice(2, 8);
const unique = (label: string) => `${label} ${run} ${Math.random().toString(36).slice(2, 8)}`;

const post = (request: APIRequestContext, data: unknown) => request.post('/api/items', { data });
const raw = (request: APIRequestContext, body: string, type = 'application/json') =>
  request.post('/api/items', { data: body, headers: { 'content-type': type } });

async function json(res: APIResponse, status: number): Promise<Body> {
  expect(res.status(), await res.text()).toBe(status);
  expect(res.headers()['content-type']).toMatch(/^application\/json/);
  return res.json();
}

const invalid = (field: string) => (body: Body) => {
  expect(body.error).toBe('invalid');
  expect(body.fields?.[field]).toEqual(expect.any(String));
};
const errorCode = (code: string) => (body: Body) => expect(body.error).toBe(code);
const listed = (body: Body) => {
  expect(body.items).toEqual(expect.any(Array));
  expect(body.total).toEqual(expect.any(Number));
};

type Row = { send: (r: APIRequestContext) => Promise<APIResponse>; status: number; check: (body: Body, r: APIRequestContext, res: APIResponse) => unknown };

// First column of the "Status do contrato" Examples → request, status and body check.
const rows: Record<string, Row> = {
  'GET /api/items?q=a': { send: (r) => r.get('/api/items?q=a'), status: 200, check: listed },
  'GET /api/items?q=': {
    send: (r) => r.get('/api/items?q='), status: 200,
    check: async (body, r) => {
      const without = await json(await r.get('/api/items'), 200);
      expect({ items: body.items, total: body.total }).toEqual({ items: without.items, total: without.total });
    },
  },
  'GET /api/items?pageSize=1': { send: (r) => r.get('/api/items?pageSize=1'), status: 200, check: (b) => expect(b.pageSize).toBe(1) },
  'GET /api/items?pageSize=100': { send: (r) => r.get('/api/items?pageSize=100'), status: 200, check: (b) => expect(b.pageSize).toBe(100) },
  'GET /api/items?pageSize=0': { send: (r) => r.get('/api/items?pageSize=0'), status: 422, check: invalid('pageSize') },
  'GET /api/items?pageSize=101': { send: (r) => r.get('/api/items?pageSize=101'), status: 422, check: invalid('pageSize') },
  'GET /api/items?page=0': { send: (r) => r.get('/api/items?page=0'), status: 422, check: invalid('page') },
  'GET /api/items?page=abc': { send: (r) => r.get('/api/items?page=abc'), status: 422, check: invalid('page') },
  'GET /api/items?page=1.5': { send: (r) => r.get('/api/items?page=1.5'), status: 422, check: invalid('page') },
  'GET /api/items?page=999': {
    send: (r) => r.get('/api/items?page=999'), status: 200,
    check: (b) => expect(b).toMatchObject({ items: [], page: 999, total: expect.any(Number) }),
  },
  'GET /api/items/inexistente': { send: (r) => r.get(`/api/items/inexistente-${run}`), status: 404, check: errorCode('not_found') },
  'GET /api/nada': { send: (r) => r.get('/api/nada'), status: 404, check: errorCode('not_found') },
  'POST /api/items com nome': {
    send: (r) => post(r, { name: unique('Item') }), status: 201,
    check: (b, _r, res) => {
      expect(b.id).toEqual(expect.any(String));
      expect(res.headers().location).toBe(`/api/items/${b.id}`);
    },
  },
  'POST /api/items com nome de 120': { send: (r) => post(r, { name: 'n'.repeat(120) }), status: 201, check: (b) => expect(b.id).toEqual(expect.any(String)) },
  'POST /api/items com nome entre espaços': {
    send: (r) => post(r, { name: `  Aparado ${run}  ` }), status: 201, check: (b) => expect(b.name).toBe(`Aparado ${run}`),
  },
  'POST /api/items com descrição de 1000': {
    send: (r) => post(r, { name: unique('Descrito'), description: 'd'.repeat(1000) }), status: 201,
    check: (b) => expect(b.description).toHaveLength(1000),
  },
  'POST /api/items sem nome': { send: (r) => post(r, { description: 'x' }), status: 422, check: invalid('name') },
  'POST /api/items com nome de espaços': { send: (r) => post(r, { name: '   ' }), status: 422, check: invalid('name') },
  'POST /api/items com nome de 121': { send: (r) => post(r, { name: 'n'.repeat(121) }), status: 422, check: invalid('name') },
  'POST /api/items com descrição de 1001': {
    send: (r) => post(r, { name: unique('Longo'), description: 'd'.repeat(1001) }), status: 422, check: invalid('description'),
  },
  'POST /api/items com JSON malformado': { send: (r) => raw(r, '{"name":'), status: 422, check: invalid('body') },
  'POST /api/items com corpo que não é objeto': { send: (r) => raw(r, '["name"]'), status: 422, check: invalid('body') },
  'POST /api/items em text/plain': { send: (r) => raw(r, 'name', 'text/plain'), status: 415, check: errorCode('unsupported_media_type') },
  'GET /api/items?fail=1': { send: (r) => r.get('/api/items?fail=1'), status: 500, check: errorCode('internal') },
  'GET /api/items?fail=1&pageSize=101': { send: (r) => r.get('/api/items?fail=1&pageSize=101'), status: 500, check: errorCode('internal') },
  'GET /api/items?fail=0': { send: (r) => r.get('/api/items?fail=0'), status: 200, check: listed },
};

for (const [label, row] of Object.entries(rows)) {
  test(`REF-5 Status do contrato [${label}]`, async ({ request }) => {
    const res = await row.send(request);
    await row.check(await json(res, row.status), request, res);
  });
}

test('REF-5 Lista paginada e ordenada', async ({ request }) => {
  const term = `Ordem${run}`;
  const created: Body[] = [];
  for (const n of [1, 2, 3]) created.push(await json(await post(request, { name: `${term} ${n}` }), 201));
  const body = await json(await request.get(`/api/items?q=${term.toUpperCase()}&pageSize=2`), 200);
  const expected = [...created].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  expect(body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
  expect(body.items.map((i: Body) => i.id)).toEqual(expected.slice(0, 2).map((i) => i.id));
});

test('REF-5 Padrões da lista', async ({ request }) => {
  expect(await json(await request.get('/api/items'), 200)).toMatchObject({ page: 1, pageSize: 20 });
});

test('REF-5 Item criado sem descrição', async ({ request }) => {
  expect(await json(await post(request, { name: unique('Sem descrição') }), 201)).toMatchObject({ description: null });
});
