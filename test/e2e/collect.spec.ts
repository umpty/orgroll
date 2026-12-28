import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test.skip(({ browserName }) => browserName !== 'chromium', 'it needs no browser');

let directory = '';
let site = '';
let own: unknown = {};

// Answers like gh: the page of the repository, then one recorded answer for each question.
const gh = `#!/bin/bash
if [[ $* == *pages* ]]; then
  [ -n "$ADDRESS" ] && echo "$ADDRESS"
  exit
fi
if [[ " $*" == *" -F owner="[0-9]* ]]; then
  echo "Could not coerce value to String" >&2
  exit 1
fi
if [[ $* == *own.graphql* ]]; then
  cat "$FAKE/own.json"
  exit
fi
turn=$(cat "$FAKE/turn")
echo $((turn + 1)) > "$FAKE/turn"
jq -e ".[$turn]" "$FAKE/answers.json"
`;

type Answer = {
  data: { repositoryOwner: { repositories: { nodes: Record<string, unknown>[] } } };
  errors?: object[];
};

function isAnswers(value: unknown): value is Answer[] {
  return Array.isArray(value);
}

function answers(): Answer[] {
  const value: unknown = JSON.parse(readFileSync('test/answers/graphql.json', 'utf8'));
  if (!isAnswers(value)) {
    throw new Error('the recorded answers are damaged');
  }
  return value;
}

function collect(given: unknown, environment: Record<string, string> = {}) {
  writeFileSync(join(directory, 'answers.json'), JSON.stringify(given));
  writeFileSync(join(directory, 'turn'), '0');
  writeFileSync(join(directory, 'own.json'), JSON.stringify(own));
  return spawnSync('bash', ['.github/collect.sh', site], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${directory}:${process.env['PATH']}`,
      FAKE: directory,
      PAUSE: '0',
      ADDRESS: 'https://acme.github.io/overview/',
      GITHUB_REPOSITORY: 'acme/overview',
      GITHUB_REPOSITORY_OWNER: 'acme',
      GITHUB_RUN_ID: '7',
      ...environment,
    },
  });
}

type Written = { repositories: Record<string, Record<string, unknown>> };

function isWritten(value: unknown): value is Written {
  return typeof value === 'object' && value !== null && 'repositories' in value;
}

function written(): Written {
  const value: unknown = JSON.parse(readFileSync(join(site, 'data.json'), 'utf8'));
  if (!isWritten(value)) {
    throw new Error('the file has no repositories');
  }
  return value;
}

test.beforeEach(() => {
  own = {};
  directory = mkdtempSync(join(tmpdir(), 'orgroll-'));
  site = join(directory, 'site');
  cpSync('dist', site, { recursive: true });
  writeFileSync(join(directory, 'gh'), gh);
  chmodSync(join(directory, 'gh'), 0o755);
});

test.afterEach(() => rmSync(directory, { recursive: true }));

test('writes every page of repositories', () => {
  const { status, stdout } = collect(answers());
  expect(stdout).toBe('umpty: 54 repositories\n');
  expect(status).toBe(0);
  const { repositories } = written();
  expect(repositories['hardfold']).toMatchObject({ version: 'v0.1.0', checks: 'passing' });
  expect(repositories['hardfold']?.['mark']).toMatch(/^<svg/);
  expect(readFileSync(join(site, '404.html'), 'utf8')).toContain('<base href="/overview/"');
});

for (const [address, base] of [
  ['https://umpty.org/orgroll/', '/orgroll/'],
  ['https://umpty.org/orgroll', '/orgroll/'],
  ['http://acme.org/', '/'],
]) {
  test(`finds the path of the site in ${address}`, () => {
    expect(collect(answers(), { ADDRESS: address ?? '' }).status).toBe(0);
    expect(readFileSync(join(site, '404.html'), 'utf8')).toContain(`<base href="${base}"`);
  });
}

test('never writes a private repository, also when the token can see it', () => {
  const given = answers();
  const nodes = given[0]?.data.repositoryOwner.repositories.nodes ?? [];
  nodes.push({ ...nodes[0], name: 'hidden-one', isPrivate: true });
  nodes.push({ ...nodes[0], name: 'hidden-two', visibility: 'INTERNAL' });
  expect(collect(given).status).toBe(0);
  expect(readFileSync(join(site, 'data.json'), 'utf8')).not.toContain('hidden-');
});

test('a refused check is unknown and not passing', () => {
  const given = answers();
  const first = given[0];
  const nodes = first?.data.repositoryOwner.repositories.nodes ?? [];
  if (first === undefined) {
    throw new Error('there is no answer');
  }
  const path = ['repositoryOwner', 'repositories', 'nodes', 1, 'defaultBranchRef', 'target'];
  first.errors = [{ type: 'FORBIDDEN', path }];
  nodes[1] = { ...nodes[1], name: 'refused' };
  expect(collect(given).status).toBe(0);
  expect(written().repositories['refused']?.['checks']).toBe('unknown');
});

test('a large picture is only announced', () => {
  const given = answers();
  const nodes = given[0]?.data.repositoryOwner.repositories.nodes ?? [];
  nodes[0] = { ...nodes[0], name: 'large', mark: { byteSize: 9000, text: 'x' } };
  collect(given);
  expect(written().repositories['large']?.['mark']).toBe(true);
});

test('fails without a list, and leaves the site as it was', () => {
  const { status, stderr } = collect([]);
  expect(status).toBe(1);
  expect(stderr).toContain('GitHub did not list the repositories of acme');
  expect(readFileSync(join(site, 'data.json'), 'utf8').trim()).toBe('{}');
});

test('says what to do when Pages is off', () => {
  const { status, stderr } = collect(answers(), { ADDRESS: '' });
  expect(status).toBe(1);
  expect(stderr).toContain('Settings, Pages, Source');
});

test('follows the owner that the page names', () => {
  const page = join(site, 'index.html');
  const html = readFileSync(page, 'utf8');
  expect(html).toMatch(/<meta name="owner" content="">/);
  writeFileSync(page, html.replace('name="owner" content=""', 'name="owner" content="other"'));
  expect(collect([]).stderr).toContain('of other');
  expect(execFileSync('ls', [site], { encoding: 'utf8' })).not.toContain('old');
});

const run = (status: string, conclusion: string | null, id: number) => ({
  __typename: 'CheckRun',
  status,
  conclusion,
  checkSuite: { workflowRun: { databaseId: id } },
});
const publishing = run('IN_PROGRESS', null, 7);

for (const [state, nodes] of [
  ['passing', [run('COMPLETED', 'SUCCESS', 7), run('COMPLETED', 'SKIPPED', 6), publishing]],
  ['failing', [run('COMPLETED', 'FAILURE', 6), run('COMPLETED', 'SUCCESS', 7), publishing]],
  ['failing', [{ __typename: 'StatusContext', state: 'ERROR' }, publishing]],
  ['running', [run('QUEUED', null, 8), publishing]],
  ['none', [publishing]],
  ['unknown', [run('COMPLETED', 'SOMETHING_NEW', 6), publishing]],
] as const) {
  test(`its own check does not hide that the publishing repository is ${state}, of ${nodes.length}`, () => {
    const contexts = { pageInfo: { hasNextPage: false }, nodes };
    own = {
      data: { repository: { defaultBranchRef: { target: { statusCheckRollup: { contexts } } } } },
    };
    const done = collect(answers(), { GITHUB_REPOSITORY: 'umpty/hardfold' });
    expect(done.status).toBe(0);
    expect(written().repositories['hardfold']?.['checks']).toBe(state);
    expect(written().repositories['redirproof']?.['checks']).toBe('passing');
  });
}

test('its own state is unknown when GitHub does not tell it', () => {
  collect(answers(), { GITHUB_REPOSITORY: 'umpty/hardfold' });
  expect(written().repositories['hardfold']?.['checks']).toBe('unknown');
});

test('asks for public repositories, of an owner whose name is a number too', () => {
  const done = collect(answers(), { GITHUB_REPOSITORY_OWNER: '1234' });
  expect(done.stderr).toBe('');
  expect(done.status).toBe(0);
  expect(readFileSync('.github/collect.graphql', 'utf8')).toContain('privacy: PUBLIC');
});

test('only umpty checks by the rules of umpty and makes releases', () => {
  const jobs = (name: string) =>
    readFileSync(`.github/workflows/${name}.yml`, 'utf8').split(/^jobs:$/m)[1] ?? '';
  const conditions = (name: string) => jobs(name).match(/^ {4}if: .*$/gm) ?? [];
  const count = (name: string) => jobs(name).match(/^ {2}[a-z]+:$/gm)?.length;
  for (const name of ['ci', 'tag']) {
    expect(conditions(name)).toHaveLength(count(name) ?? 0);
    for (const condition of conditions(name)) {
      expect(condition).toContain("github.repository == 'umpty/orgroll'");
    }
  }
  const [first = '', ...others] = jobs('release')
    .split(/^(?= {2}[a-z]+:$)/m)
    .filter((job) => job.trim());
  expect(first).toMatch(/^ {4}if: .*github\.repository == 'umpty\/orgroll'/m);
  expect(others.length).toBeGreaterThan(0);
  for (const job of others) {
    expect(job).toMatch(/^ {4}needs: /m);
    expect(job).not.toMatch(/^ {4}if: /m);
  }
  expect(conditions('fork')).toHaveLength(1);
  expect(conditions('fork')[0]).toContain("github.repository != 'umpty/orgroll'");
});
