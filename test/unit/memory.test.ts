import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { recall, recallLimit, remember, rememberLimit } from '../../src/memory.ts';
import { numbers, repository } from './answers.ts';

const key = 'orgroll:numbers:umpty';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

test.each([
  numbers({
    more: { total: 5 },
    pulls: {
      total: 1,
      each: new Map([
        ['constructor', 1],
        ['__proto__', 2],
      ]),
    },
  }),
  numbers({ more: { total: undefined }, pulls: { total: 900, each: undefined } }),
  numbers({ pulls: undefined, repositories: [repository({ pushedAt: undefined })] }),
])('returns what was kept', (kept) => {
  remember({ at: 5, numbers: kept });
  expect(recall('UMPTY')).toEqual({ at: 5, numbers: kept });
});

test.each([
  '',
  '{',
  'null',
  '{"version":1}',
  '{"version":2}',
  '{"version":2,"at":1}',
  '{"version":2,"at":99999999999999,"numbers":{"repositories":[]}}',
  '{"version":2,"at":1,"numbers":{"repositories":[{"name":"one"}]}}',
])('ignores damaged numbers: %s', (stored) => {
  localStorage.setItem(key, stored);
  expect(recall('umpty')).toBeUndefined();
});

test('keeps three owners and nothing of other projects', () => {
  localStorage.setItem('other:key', '1');
  for (const [at, owner] of ['a', 'b', 'c', 'd'].entries()) {
    remember({ at, numbers: numbers({ owner }) });
  }
  expect(Object.keys(localStorage).sort()).toEqual([
    'orgroll:numbers:b',
    'orgroll:numbers:c',
    'orgroll:numbers:d',
    'other:key',
  ]);
});

test('makes room by dropping other owners', () => {
  remember({ at: 1, numbers: numbers({ owner: 'old' }) });
  const { setItem } = Storage.prototype;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, ...entry) {
    if (localStorage.length > 0) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    setItem.apply(this, entry);
  });
  remember({ at: 2, numbers: numbers() });
  expect(Object.keys(localStorage)).toEqual([key]);
});

test('works without storage', () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  remember({ at: 1, numbers: numbers() });
  rememberLimit(Date.now() + 1000);
  expect(recall('umpty')).toBeUndefined();
  expect(recallLimit()).toBe(0);
});

test('remembers the limit, unless it is too far away to be true', () => {
  const soon = Date.now() + 1000;
  rememberLimit(soon);
  expect(recallLimit()).toBe(soon);
  rememberLimit(Date.now() + 1e10);
  expect(recallLimit()).toBe(0);
});

test('remembers until when it holds back, unless that is too far away to be true', () => {
  const rest = Date.now() + 1000;
  remember({ at: 5, numbers: numbers({ rest }) });
  expect(recall('umpty')?.numbers.rest).toBe(rest);
  remember({ at: 5, numbers: numbers({ rest: Date.now() + 1e10 }) });
  expect(recall('umpty')?.numbers.rest).toBeUndefined();
});
