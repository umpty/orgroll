import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { test as base, expect, type Page, type Route } from '@playwright/test';
import { serve } from './server.ts';

const path = '/orgroll/';
/** Addresses of others, which a test answers itself. */
export const elsewhere = 'https://acme.github.io';
export const domain = 'https://umpty.org';
const github =
  /^https:\/\/(api\.github\.com|avatars\.githubusercontent\.com|raw\.githubusercontent\.com)\//;
const mark =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><path fill="#ffd60a" d="M0 0h80v80H0z"/></svg>';

// What Chromium and WebKit, Firefox and WebKit say when an answer is an error or does not come.
const refusal =
  /^Failed to load resource|Cross-Origin Request Blocked|due to access control checks/;

/** A browser that just started on a busy machine needs more than the usual five seconds. */
const firstAnswer = 30_000;

export const recordedAt = new Date('2026-12-27T18:52:00Z');

function recorded(name: string): string {
  return readFileSync(`test/answers/${name}.json`, 'utf8');
}

const exposed = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers':
    'ETag, Link, Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset',
};

/** Answers a request the way GitHub does. */
export async function answer(
  route: Route,
  body: string,
  { status = 200, headers = {} }: { status?: number; headers?: Record<string, string> } = {},
): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json; charset=utf-8',
    headers: { ...exposed, 'x-ratelimit-remaining': '50', ...headers },
    body,
  });
}

async function answerRecorded(route: Route): Promise<void> {
  const { hostname, pathname } = new URL(route.request().url());
  if (hostname !== 'api.github.com') {
    await route.fulfill({ contentType: 'image/svg+xml', headers: exposed, body: mark });
  } else if (pathname === '/search/issues') {
    await answer(route, recorded('pulls'));
  } else {
    await answer(route, recorded('repositories'));
  }
}

type Options = {
  /** The test makes GitHub refuse something, which every browser logs as an error. */
  readonly refused: boolean;
};

/**
 * A test of the built site, with recorded answers of GitHub. It fails when a page logs an error or
 * asks anybody but the site and GitHub for anything.
 */
export const test = base.extend<Options, { origin: string }>({
  refused: [false, { option: true }],
  origin: [
    async ({ browserName: _ }, use) => {
      const server = await serve('dist', path);
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('the server has no port');
      }
      await use(`http://127.0.0.1:${address.port}`);
      server.closeAllConnections();
      server.close();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ origin }, use) => use(`${origin}${path}`),
  page: async ({ page, origin, refused }, use) => {
    const problems: string[] = [];
    await page.route(github, answerRecorded);
    page.on('request', (request) => {
      const url = request.url();
      const own = [origin, elsewhere, domain].some((site) => url.startsWith(`${site}/`));
      if (!own && !url.startsWith('data:') && !github.test(url)) {
        problems.push(`request to ${url}`);
      }
    });
    page.on('console', (message) => {
      const expected = refused && refusal.test(message.text());
      if ((message.type() === 'error' || message.type() === 'warning') && !expected) {
        problems.push(message.text());
      }
    });
    page.on('pageerror', (error) => problems.push(error.message));
    // The controls of the page come and go until the first answer is there.
    const goto = page.goto.bind(page);
    page.goto = async (...address) => {
      const response = await goto(...address);
      const loading = page.locator('#overview[aria-busy="true"]:not([hidden])');
      await expect(loading).toHaveCount(0, { timeout: firstAnswer });
      return response;
    };
    await use(page);
    expect(problems).toEqual([]);
  },
});

/** Checks what is on the page now with axe, in light and in dark. */
export async function expectAccessible(page: Page): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html)}`);
    expect(found, colorScheme).toEqual([]);
  }
}

/** Checks that nothing sticks out at the narrowest width that is supported. */
export async function expectFits(page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 640 });
  // The page clips what is too wide, so the width of the document does not show it.
  const sticking = await page
    .locator('body *')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5)
        .map((element) => element.outerHTML.slice(0, 200)),
    );
  expect(sticking).toEqual([]);
}

export { expect };
