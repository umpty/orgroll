import { afterEach, expect, test, vi } from 'vitest';
import { ReadError, readNumbers } from '../../src/github.ts';
import { raw } from './answers.ts';

type Reply = { body?: unknown; text?: string; status?: number; headers?: Record<string, string> };

const pulls = { total_count: 0, incomplete_results: false, items: [] };

function answer({ body, text, status = 200, headers = {} }: Reply): Response {
  return new Response(text ?? JSON.stringify(body), {
    status,
    headers: { 'x-ratelimit-remaining': '50', 'x-ratelimit-reset': '2000000000', ...headers },
  });
}

function github(reply: (url: URL) => Reply | undefined) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address);
    asked.push(url.pathname + url.search);
    return answer(reply(url) ?? { body: url.pathname.startsWith('/search') ? pulls : [] });
  });
  return asked;
}

function repositories(url: URL, reply: Reply): Reply | undefined {
  return url.pathname.endsWith('/repos') ? reply : undefined;
}

const refuse = (reply: Reply) => github((url) => repositories(url, reply));

async function failure(): Promise<ReadError> {
  const error = await readNumbers('umpty').catch((caught: unknown) => caught);
  if (!(error instanceof ReadError)) {
    throw new Error('it did not fail');
  }
  return error;
}

afterEach(() => vi.unstubAllGlobals());

test('asks two things for a small owner', async () => {
  const asked = refuse({ body: [raw('one')] });
  const found = await readNumbers('umpty');
  expect(asked).toHaveLength(2);
  expect(found).toMatchObject({ owner: 'Umpty', pages: 1, more: undefined, rest: undefined });
  expect(found.repositories.map(({ name }) => name)).toEqual(['one']);
});

test('leaves out what is private, or does not say that it is not', async () => {
  refuse({
    body: [raw('one'), raw('two', { private: true }), raw('three', { private: undefined })],
  });
  expect((await readNumbers('umpty')).repositories).toHaveLength(1);
});

test('leaves out what has no usable name', async () => {
  refuse({ body: [raw('../../x'), raw(''), raw('a b'), null, 1, raw('one')] });
  expect((await readNumbers('umpty')).repositories).toHaveLength(1);
});

test('takes the invisible out of a description', async () => {
  refuse({ body: [raw('one', { description: 'a\u202eb\nc\u0007 <img src=x>' })] });
  expect((await readNumbers('umpty')).repositories[0]?.description).toBe('a b c <img src=x>');
});

function paged(last: number, total?: number) {
  return github((url) => {
    if (url.pathname === '/users/umpty') {
      return total === undefined ? { status: 500, text: '' } : { body: { public_repos: total } };
    }
    const page = Number(url.searchParams.get('page') ?? 1);
    return repositories(url, {
      body: [raw(`r${page}`), raw(`r${page + 1}`)],
      headers: { link: `<https://api.github.com/x?per_page=100&page=${last}>; rel="last"` },
    });
  });
}

test('reads every page, and a repository that moved between two only once', async () => {
  const asked = paged(3);
  const found = await readNumbers('umpty');
  expect(found.repositories.map(({ name }) => name).sort()).toEqual(['r1', 'r2', 'r3', 'r4']);
  expect(found).toMatchObject({ pages: 3, more: undefined });
  expect(asked).toHaveLength(4);
});

test('stops after ten pages and says how many there are', async () => {
  const asked = paged(72, 7123);
  expect(await readNumbers('umpty')).toMatchObject({ pages: 10, more: { total: 7123 } });
  expect(asked).toHaveLength(12);
});

test('says that there are more when it cannot read how many', async () => {
  paged(72);
  expect((await readNumbers('umpty')).more).toEqual({ total: undefined });
});

test('reads no more pages than GitHub allows', async () => {
  const asked = github((url) =>
    repositories(url, {
      body: [raw('one')],
      headers: { link: '<https://x/?page=9>; rel="last"', 'x-ratelimit-remaining': '2' },
    }),
  );
  const found = await readNumbers('umpty');
  expect(found).toMatchObject({ pages: 2, rest: 2_000_000_000_000 });
  expect(asked.filter((path) => path.includes('/repos'))).toHaveLength(2);
});

function searching(reply: Reply) {
  return github((url) =>
    url.pathname === '/search/issues' ? reply : { body: [raw('one', { open_issues_count: 9 })] },
  );
}

const item = (name: string) => ({ repository_url: `https://api.github.com/repos/umpty/${name}` });

test('counts pull requests for each repository', async () => {
  const items = [item('one'), item('__proto__'), item('one')];
  searching({ body: { total_count: 3, incomplete_results: false, items } });
  const { pulls: found } = await readNumbers('umpty');
  expect(found?.total).toBe(3);
  expect(found?.each?.get('one')).toBe(2);
});

test('knows only the total of many pull requests', async () => {
  const asked = searching({ body: { total_count: 301, incomplete_results: false, items: [] } });
  expect((await readNumbers('umpty')).pulls).toEqual({ total: 301, each: undefined });
  expect(asked).toHaveLength(2);
});

test('does not divide pull requests when some are missing from the answer', async () => {
  searching({ body: { total_count: 2, incomplete_results: false, items: [item('one')] } });
  expect((await readNumbers('umpty')).pulls).toEqual({ total: 2, each: undefined });
});

test.each<[string, Reply]>([
  ['refused', { status: 403, text: '{}', headers: { 'x-ratelimit-remaining': '0' } }],
  ['incomplete', { body: { total_count: 1, incomplete_results: true, items: [item('one')] } }],
  ['damaged', { text: '<html>' }],
  ['without a number', { body: { incomplete_results: false } }],
])('has no pull requests when the search is %s', async (_, reply) => {
  searching(reply);
  const found = await readNumbers('umpty');
  expect(found.pulls).toBeUndefined();
  expect(found.repositories).toHaveLength(1);
});

test.each<[string, Reply]>([
  ['missing', { status: 404, body: {} }],
  ['broken', { status: 500, body: {} }],
  ['broken', { status: 403, body: {} }],
  ['broken', { text: 'no json' }],
  ['broken', { body: { message: 'not a list' } }],
])('fails as %s', async (reason, reply) => {
  refuse(reply);
  expect((await failure()).reason).toBe(reason);
});

test('waits as long as GitHub says', async () => {
  refuse({ status: 403, body: {}, headers: { 'x-ratelimit-remaining': '0' } });
  expect(await failure()).toMatchObject({ reason: 'limit', until: 2_000_000_000_000 });

  refuse({ status: 429, body: {}, headers: { 'retry-after': '120' } });
  const error = await failure();
  expect(error.reason).toBe('limit');
  expect(error.until - Date.now()).toBeGreaterThan(100_000);
  expect(error.until - Date.now()).toBeLessThanOrEqual(120_000);
});

test('waits a while when GitHub does not say how long', async () => {
  refuse({ status: 429, body: {}, headers: { 'x-ratelimit-reset': 'soon' } });
  expect(await failure()).toMatchObject({ reason: 'limit' });
  refuse({
    status: 403,
    body: {},
    headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': 'soon' },
  });
  expect((await failure()).until).toBeGreaterThan(Date.now());
});

test('fails as offline without a connection', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('no connection');
  });
  expect((await failure()).reason).toBe('offline');
});
