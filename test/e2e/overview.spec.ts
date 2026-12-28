import {
  answer,
  domain,
  elsewhere,
  expect,
  expectAccessible,
  expectFits,
  recordedAt,
  test,
} from './site.ts';

const api = 'https://api.github.com/**';
const hostile = '<img src=x onerror=alert(1)>\u202e\u0007';

function repository(name: string, changes: object = {}): object {
  return {
    name,
    private: false,
    owner: { login: 'umpty' },
    pushed_at: '2026-12-27T18:00:00Z',
    ...changes,
  };
}

test('shows every repository of the recorded answer', async ({ page }) => {
  await page.clock.install({ time: recordedAt });
  await page.goto('');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('umpty');
  await expect(page.locator('tbody tr')).toHaveCount(53);
  await expect(page.locator('#total-repositories')).toHaveText('53');
  await expect(page.locator('#total-pulls')).toHaveText('21');
  await expect(page.locator('#total-issues')).toHaveText('26');
  await expect(page.locator('#state')).toHaveText('Live from GitHub');
  await expect(page.locator('tbody b').first()).toHaveText('sshtidy');
  await expect(page.locator('tbody time').first()).toHaveText('1 min ago');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'light');
});

test('finds a repository with the keyboard alone, and shares what it shows', async ({ page }) => {
  await page.goto('?sort=name');
  await expect(page.locator('tbody b').first()).toHaveText('.github');
  await page.getByRole('searchbox').focus();
  await page.keyboard.type('playlist rust');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page).toHaveURL(/\?sort=name&q=playlist\+rust$/);
  await page.reload();
  await expect(page.locator('tbody tr')).toHaveCount(2);
});

test('the search has room on the narrowest screen', async ({ page }) => {
  await page.goto('');
  await expectFits(page);
  const box = await page.getByRole('searchbox').boundingBox();
  expect(box?.width).toBeGreaterThan(140);
});

test('hostile text stays text and sticks out nowhere', async ({ page }) => {
  await page.route(api, async (route) => {
    const long = repository('w'.repeat(100), {
      description: 'W'.repeat(350),
      language: hostile,
      stargazers_count: 123456789,
      open_issues_count: 98765,
    });
    const body = [repository('bad', { description: hostile, topics: [hostile] }), long];
    await answer(route, JSON.stringify(body));
  });
  await page.goto('');
  await expect(page.locator('tbody .about').first()).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('tbody .about img')).toHaveCount(0);
  await expectFits(page);
  await expectAccessible(page);
  await page.setViewportSize({ width: 1024, height: 800 });
  const width = await page.locator('#repositories').evaluate((table) => table.scrollWidth);
  expect(width).toBeLessThanOrEqual(1024);
});

test('shows what the workflow wrote', async ({ page }) => {
  await page.clock.install({ time: recordedAt });
  const failing = { version: 'v2.0.0', commits: 7, checks: 'failing', mark: false };
  await page.route('**/data.json', (route) =>
    route.fulfill({
      json: {
        version: 1,
        owner: 'umpty',
        at: '2026-12-27T18:40:00Z',
        repositories: { sshtidy: failing },
      },
    }),
  );
  await page.goto('');
  await expect(page.locator('#total-failing')).toHaveText('1');
  await expect(page.locator('#extra-state')).toHaveText(
    'Checks, versions and commits read 12 min ago',
  );
  await expect(page.getByRole('row', { name: 'sshtidy' })).toContainText('Failing');
  await expectAccessible(page);
  await expectFits(page);
});

test('reads its owner from the address of Pages', async ({ page, origin }) => {
  const asked: string[] = [];
  await page.route(`${elsewhere}/**`, async (route) => {
    const address = route.request().url().replace(elsewhere, origin);
    await route.fulfill({ response: await route.fetch({ url: address }) });
  });
  await page.route(api, async (route) => {
    asked.push(route.request().url());
    await answer(route, '[]');
  });
  await page.goto(`${elsewhere}/orgroll/`);
  await expect(page.getByText('No public repositories')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('acme');
  expect(asked.every((url) => /\/users\/acme\/|user:acme/.test(url))).toBe(true);
});

for (const owner of ['umpty', 'acme']) {
  test(`reads ${owner} from the file of the workflow on a domain of its own`, async ({
    page,
    origin,
  }) => {
    const asked: string[] = [];
    await page.route(`${domain}/**`, async (route) => {
      const address = route.request().url().replace(domain, origin);
      await route.fulfill({ response: await route.fetch({ url: address }) });
    });
    await page.route(`${domain}/orgroll/data.json`, (route) =>
      route.fulfill({
        json: { version: 1, owner, at: '2026-12-27T18:40:00Z', repositories: {} },
      }),
    );
    await page.route(api, async (route) => {
      asked.push(route.request().url());
      await answer(route, '[]');
    });
    await page.goto(`${domain}/orgroll/`);
    await expect(page.getByText('No public repositories')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(owner);
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every((url) => url.includes(`/users/${owner}/`) || url.includes(`user:${owner}`)),
    ).toBe(true);
  });
}

test('asks for a name where nothing tells one', async ({ page, origin }) => {
  await page.route(`${domain}/**`, async (route) => {
    const address = route.request().url().replace(domain, origin);
    await route.fulfill({ response: await route.fetch({ url: address }) });
  });
  await page.goto(`${domain}/orgroll/`);
  await expect(page.getByRole('alert')).toHaveText('Choose an organization');
  await expect(page.locator('body')).not.toContainText('umpty');
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/',
  );
  await expectAccessible(page);
  await page.getByLabel('Organization or user').fill('umpty');
  await page.keyboard.press('Enter');
  await expect(page.locator('tbody tr')).toHaveCount(53);
});

test('a name that is none asks GitHub nothing', async ({ page }) => {
  await page.route(api, () => {
    throw new Error('it asked GitHub');
  });
  await page.goto('?org=../secret');
  await expect(page.getByRole('alert')).toHaveText('Not a name on GitHub');
  await expectAccessible(page);
  await expectFits(page);
});

test.describe('when GitHub refuses', () => {
  test.use({ refused: true });

  test('says when it goes on, and keeps the last numbers', async ({ page }) => {
    await page.clock.install({ time: recordedAt });
    await page.goto('');
    await expect(page.locator('tbody tr')).toHaveCount(53);
    await page.route(api, (route) =>
      answer(route, '{}', {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': String(recordedAt.getTime() / 1000 + 1800),
        },
      }),
    );
    await page.clock.runFor(2 * 60_000);
    await expect(page.locator('#alarm')).toContainText("GitHub's limit is reached, goes on at");
    await expect(page.locator('#state')).toHaveText('Numbers from 2 min ago');
    await expect(page.locator('tbody tr')).toHaveCount(53);
    await page.unroute(api);
    await page.clock.runFor(28 * 60_000);
    await expect(page.locator('#state')).toHaveText('Live from GitHub');
    await expect(page.locator('#alarm')).toBeEmpty();
  });

  test('offers another name for one that does not exist', async ({ page }) => {
    await page.route(api, (route) => answer(route, '{}', { status: 404 }));
    await page.goto('?org=nobody');
    await expect(page.getByRole('alert')).toHaveText('GitHub knows no nobody');
    await page.unroute(api);
    await page.getByLabel('Organization or user').fill('umpty');
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(53);
    await expect(page).toHaveURL(/\?org=umpty$/);
  });

  test('tries again when there was no connection', async ({ page }) => {
    await page.route(api, (route) => route.abort());
    await page.goto('');
    await expect(page.getByRole('alert')).toHaveText('No connection to GitHub');
    await expectAccessible(page);
    await page.unroute(api);
    await page.locator('#problem').getByRole('button', { name: 'Retry' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(53);
  });
});
