import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import markup from '../../index.html?raw';
import { remember } from '../../src/memory.ts';
import { numbers, raw, repository } from './answers.ts';

const yellow =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Cpath fill="%23ffd60a" d="M0 0h80v80H0z"/%3E%3C/svg%3E';
const start = location.href;
const extra = { version: 'v1.0.0', commits: 3, checks: 'failing', mark: '<svg/>' };

let file: unknown = {};
let repositories: unknown[] = [];
let pulls: object = {};
let status = 200;
let opened = 0;

beforeEach(() => {
  localStorage.clear();
  file = {};
  status = 200;
  repositories = [
    raw('alpha', { open_issues_count: 3, language: 'Rust', description: '<b>bold</b>' }),
    raw('beta', { stargazers_count: 1200, fork: true, pushed_at: null }),
  ];
  pulls = {
    total_count: 1,
    incomplete_results: false,
    items: [{ repository_url: 'https://api.github.com/repos/umpty/alpha' }],
  };
  vi.stubGlobal('fetch', async (address: string) => {
    if (address === './data.json') {
      return new Response(JSON.stringify(file));
    }
    if (address.includes('/search/')) {
      return new Response(JSON.stringify(pulls));
    }
    return new Response(JSON.stringify(repositories), {
      status,
      headers: { 'x-ratelimit-remaining': '50' },
    });
  });
  const { set } = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src') ?? {};
  vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLImageElement,
    address: string,
  ) {
    set?.call(this, address.includes('/beta/') ? 'data:,' : yellow);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', start);
});

async function open(query = ''): Promise<void> {
  history.replaceState(null, '', `${location.pathname}${query}`);
  const page = new DOMParser().parseFromString(markup, 'text/html');
  for (const old of document.head.querySelectorAll('meta[name], link[rel="icon"]')) {
    old.remove();
  }
  document.head.append(...page.head.querySelectorAll('meta[name], link[rel="icon"]'));
  document.body.replaceWith(page.body);
  // Another query makes the browser run the module again.
  opened += 1;
  await import(/* @vite-ignore */ `../../src/main.ts?opened=${opened}`);
}

const text = (selector: string) => document.querySelector(selector)?.textContent?.trim();
const shown = (selector: string) => document.querySelector(selector)?.closest('[hidden]') === null;
const names = () => [...document.querySelectorAll('tbody b')].map((name) => name.textContent);

async function click(selector: string): Promise<void> {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`there is no ${selector}`);
  }
  await userEvent.click(element, { force: true });
}

test('shows the owner, the totals and the rows, and leaves out what it does not know', async () => {
  await open();
  await vi.waitFor(() => expect(names()).toEqual(['alpha', 'beta']));
  expect(document.title).toBe('Umpty');
  expect(text('#state')).toBe('Live from GitHub');
  expect(text('#total-stars')).toBe('1,200');
  expect([text('#total-pulls'), text('#total-issues')]).toEqual(['1', '2']);
  for (const unknown of ['#total-commits', '#total-failing', '#total-released', '#total-open']) {
    expect(shown(unknown)).toBe(false);
  }
  expect(text('tbody .about')).toBe('<b>bold</b>');
  expect(document.querySelector('tbody a')?.getAttribute('href')).toBe(
    'https://github.com/Umpty/alpha',
  );
  await vi.waitFor(() => expect(document.documentElement.dataset['accent']).toBe('light'));
  expect(document.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(
    'https://avatars.githubusercontent.com/u/1?s=80',
  );
  await vi.waitFor(() => expect(document.querySelectorAll('.mark[data-shown]')).toHaveLength(1));
});

test('adds what the workflow wrote, with its age', async () => {
  const at = new Date(Date.now() - 12 * 60_000).toISOString();
  file = { version: 1, owner: 'umpty', at, repositories: { alpha: extra } };
  await open();
  await vi.waitFor(() => expect(text('#total-failing')).toBe('1'));
  expect(text('#extra-state')).toBe('Checks, versions and commits from 12 min ago');
  expect(text('tbody .checks')).toBe('Failing');
  expect(text('tbody .version')).toBe('1.0.0');
  await click('[data-order="checks"]');
  expect(document.querySelector('th[aria-sort]')?.textContent).toBe('Checks');
});

test('reads the file of the workflow again when it is old', async () => {
  const written = (minutes: number, commits: number) => ({
    version: 1,
    owner: 'umpty',
    at: new Date(Date.now() - minutes * 60_000).toISOString(),
    repositories: { alpha: { ...extra, commits } },
  });
  status = 502;
  file = written(40, 3);
  await open();
  await vi.waitFor(() => expect(text('#problem-title')).toBe('GitHub gave no usable answer'));
  file = written(1, 4);
  status = 200;
  await click('#problem .retry');
  await vi.waitFor(() => expect(text('#total-commits')).toBe('4'));
  expect(text('#extra-state')).toBe('Checks, versions and commits from 1 min ago');
});

test('filters, searches and sorts, and keeps it in the address', async () => {
  await open('?q=alp&sort=checks');
  await vi.waitFor(() => expect(names()).toEqual(['alpha']));
  await userEvent.fill(document.querySelector('#search') ?? document.body, 'zzz');
  expect(text('#nothing-title')).toBe('Nothing found');
  await click('#nothing-reset');
  expect(names()).toHaveLength(2);
  await click('[data-show="fork"]');
  expect(names()).toEqual(['beta']);
  expect(location.search).toBe('?sort=checks&show=fork');
  await click('[data-show=""]');
  await click('[data-order="name"]');
  expect(names()).toEqual(['alpha', 'beta']);
  await click('[data-order="name"]');
  expect(names()).toEqual(['beta', 'alpha']);
  const sort = document.querySelector('#sort');
  if (!(sort instanceof HTMLSelectElement)) {
    throw new Error('the page has no way to sort');
  }
  sort.value = 'stars';
  sort.dispatchEvent(new Event('change'));
  expect(names()).toEqual(['beta', 'alpha']);
  expect(location.search).toBe('?sort=stars');
});

test('puts pull requests and issues together when it cannot tell them apart', async () => {
  pulls = { incomplete_results: true };
  await open('?sort=pulls');
  await vi.waitFor(() => expect(text('#total-open')).toBe('3'));
  expect(shown('#total-pulls')).toBe(false);
  expect(document.querySelector('th[aria-sort]')?.textContent).toBe('Open');
});

test('says how much it left out, and shows old numbers with their age', async () => {
  status = 502;
  remember({
    at: Date.now() - 20 * 60_000,
    numbers: numbers({ more: { total: 7000 }, repositories: [repository()] }),
  });
  await open();
  await vi.waitFor(() => expect(text('#alarm')).toBe('GitHub gave no usable answer'));
  expect(text('#state')).toBe('Numbers from 20 min ago');
  expect(text('#total-repositories')).toBe('7,000');
  expect(text('#extra-state')).toBe('Only the 1 repositories pushed last');
  status = 200;
  await click('.states .retry');
  await vi.waitFor(() => expect(text('#state')).toBe('Live from GitHub'));
  expect(text('#alarm')).toBe('');
});

test('asks for another name when GitHub does not know this one', async () => {
  status = 404;
  await open('?org=nobody');
  await vi.waitFor(() => expect(text('#problem-title')).toBe('GitHub knows no nobody'));
  expect(shown('#other')).toBe(true);
  expect(shown('#overview')).toBe(false);
});

test('asks GitHub nothing about what cannot be a name', async () => {
  await open('?org=a/b');
  await vi.waitFor(() => expect(text('#problem-title')).toBe('Not a name on GitHub'));
  expect(document.querySelector('#other-name')).toHaveProperty('value', 'a/b');
  expect(localStorage).toHaveLength(0);
});

test('an owner without repositories is not a failed search', async () => {
  repositories = [];
  await open();
  await vi.waitFor(() => expect(shown('#nothing')).toBe(true));
  expect(text('#nothing-title')).toBe('No public repositories');
  expect(shown('#nothing-reset')).toBe(false);
});
