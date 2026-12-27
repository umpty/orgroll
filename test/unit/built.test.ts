import { afterEach, expect, test, vi } from 'vitest';
import { parseBuilt, readBuilt } from '../../src/built.ts';

const file = { version: 1, owner: 'umpty', at: '2026-12-27T18:00:00Z', repositories: {} };

afterEach(() => vi.unstubAllGlobals());

test('reads what the workflow wrote', () => {
  const one = { version: 'v1.2.3', commits: 4, checks: 'failing', mark: '<svg/>' };
  const built = parseBuilt({ ...file, repositories: { one, 'not a name': one } });
  expect(built?.at).toBe(Date.parse(file.at));
  expect([...(built?.each ?? [])]).toEqual([['one', { ...one, version: '1.2.3' }]]);
});

test('takes damaged values as unknown, never as good news', () => {
  const built = parseBuilt({
    ...file,
    repositories: { one: { checks: 'fine', commits: -1 }, two: 1 },
  });
  const unknown = { version: '', commits: undefined, checks: 'unknown', mark: false };
  expect([...(built?.each.values() ?? [])]).toEqual([unknown, unknown]);
});

test('keeps the v of a version that is a word', () => {
  const built = parseBuilt({ ...file, repositories: { one: { version: 'vnext', mark: true } } });
  expect(built?.each.get('one')).toMatchObject({ version: 'vnext', mark: true });
});

test.each([
  {},
  null,
  [],
  { ...file, version: 2 },
  { ...file, owner: 'a/b' },
  { ...file, owner: 1 },
  { ...file, at: 'x' },
  { ...file, repositories: [] },
])('takes %j as no file', (value) => {
  expect(parseBuilt(value)).toBeUndefined();
});

test('goes on without the file', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  expect(await readBuilt('./data.json')).toBeUndefined();
  vi.stubGlobal('fetch', async () => new Response('<html>'));
  expect(await readBuilt('./data.json')).toBeUndefined();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(file)));
  expect((await readBuilt('./data.json'))?.owner).toBe('umpty');
});
