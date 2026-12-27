import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { recall, remember, rememberLimit } from '../../src/memory.ts';
import { interval, type News, Refresher } from '../../src/refresh.ts';
import { numbers, raw } from './answers.ts';

const minute = 60_000;
let asked = 0;
let reply: () => Response;
let hidden = false;
const later = setTimeout;
const listening: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

const good = (headers: Record<string, string> = {}) =>
  new Response(JSON.stringify([raw('one')]), {
    headers: { 'x-ratelimit-remaining': '50', ...headers },
  });
const limited = (until: number) =>
  new Response('{}', {
    status: 403,
    headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(until / 1000) },
  });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date('2026-12-27T19:00:00Z') });
  asked = 0;
  hidden = false;
  reply = good;
  for (const target of [document, window]) {
    const { addEventListener } = target;
    vi.spyOn(target, 'addEventListener').mockImplementation((name, listener) => {
      listening.push([target, name, listener]);
      addEventListener.call(target, name, listener);
    });
  }
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.stubGlobal('fetch', async (address: string) => {
    if (address.includes('/search/')) {
      return new Response('{"total_count":0,"incomplete_results":false,"items":[]}');
    }
    asked += 1;
    return reply();
  });
});

afterEach(() => {
  for (const [target, name, listener] of listening.splice(0)) {
    target.removeEventListener(name, listener);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Lets time pass. An answer is read outside of the clock of the test, so it gets a moment each time. */
async function pass(minutes: number): Promise<void> {
  for (let passed = 0; passed <= minutes; passed += 1) {
    await vi.advanceTimersByTimeAsync(passed === 0 ? 0 : minute);
    for (let turn = 0; turn < 3; turn += 1) {
      await new Promise((done) => later(done, 0));
    }
  }
}

async function begin(): Promise<{ refresher: Refresher; last: () => News | undefined }> {
  let news: News | undefined;
  const refresher = new Refresher('umpty', (latest) => {
    news = latest;
  });
  refresher.start();
  await pass(0);
  return { refresher, last: () => news };
}

test('asks at most half of what GitHub allows, whatever the size', async () => {
  const { last } = await begin();
  expect(last()?.kept?.numbers.repositories).toHaveLength(1);
  await pass(60);
  expect(asked).toBeGreaterThan(25);
  expect(asked).toBeLessThanOrEqual(31);
  expect(interval(numbers({ pages: 10 }))).toBe(20 * minute);
  expect(interval(numbers({ pages: 10, more: { total: 7000 } }))).toBe(22 * minute);
});

test('asks nothing while the page is hidden, and at once when it comes back', async () => {
  await begin();
  hidden = true;
  await pass(60);
  expect(asked).toBe(1);
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await pass(0);
  expect(asked).toBe(2);
});

test('a reload within two minutes asks nothing', async () => {
  remember({ at: Date.now() - minute, numbers: numbers() });
  const { last } = await begin();
  expect(asked).toBe(0);
  expect(last()).toMatchObject({ busy: false, problem: undefined });
  await pass(1);
  expect(asked).toBe(1);
});

test('keeps the last numbers at the limit and goes on when it ends', async () => {
  const { last } = await begin();
  const until = Date.now() + 40 * minute;
  reply = () => limited(until);
  await pass(2);
  expect(last()).toMatchObject({ problem: { reason: 'limit', until }, busy: false });
  expect(last()?.kept).toBeDefined();
  reply = good;
  await pass(37);
  expect(asked).toBe(2);
  await pass(1);
  expect(asked).toBe(3);
  expect(last()?.problem).toBeUndefined();
});

test('waits for a limit that another tab met, also when asked to hurry', async () => {
  rememberLimit(Date.now() + 5 * minute);
  const { refresher, last } = await begin();
  refresher.again();
  await pass(4);
  expect(asked).toBe(0);
  expect(last()?.problem?.reason).toBe('limit');
  await pass(1);
  expect(asked).toBe(1);
});

test('does not spin when GitHub names a moment far away', async () => {
  reply = () => limited(Date.now() + 4e9);
  await begin();
  await pass(60);
  expect(asked).toBe(1);
});

test('says that it waits for the next hour when little is left, also after a reload', async () => {
  const reset = Date.now() + 30 * minute;
  reply = () => good({ 'x-ratelimit-remaining': '5', 'x-ratelimit-reset': String(reset / 1000) });
  const { last } = await begin();
  const near = { reason: 'near', until: reset };
  expect(last()?.problem).toEqual(near);
  await pass(20);
  const second = await begin();
  expect(second.last()?.problem).toEqual(near);
  await pass(9);
  expect(asked).toBe(1);
  reply = good;
  await pass(1);
  expect(asked).toBeGreaterThan(1);
  expect(last()?.problem).toBeUndefined();
});

test('says nothing when the limit ends before it would ask again', async () => {
  const reset = Date.now() + minute;
  reply = () => good({ 'x-ratelimit-remaining': '5', 'x-ratelimit-reset': String(reset / 1000) });
  expect((await begin()).last()?.problem).toBeUndefined();
});

test('tries again after a failure, and at once when somebody asks', async () => {
  reply = () => new Response('', { status: 502 });
  const { refresher, last } = await begin();
  expect(last()).toMatchObject({ kept: undefined, problem: { reason: 'broken' } });
  await pass(2);
  expect(asked).toBe(2);
  reply = good;
  refresher.again();
  await pass(0);
  expect(last()?.problem).toBeUndefined();
  window.dispatchEvent(new Event('online'));
  await pass(0);
  expect(recall('umpty')).toBeDefined();
});

test('asks once about an owner that does not exist', async () => {
  reply = () => new Response('{}', { status: 404 });
  const { last } = await begin();
  await pass(60);
  expect(asked).toBe(1);
  expect(last()?.problem?.reason).toBe('missing');
});
