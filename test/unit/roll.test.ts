import { expect, test } from 'vitest';
import { type Built, type Extra, parseBuilt } from '../../src/built.ts';
import { makeRoll } from '../../src/roll.ts';
import { numbers, repository } from './answers.ts';

const year = 366 * 24 * 60 * 60 * 1000;

function built(repositories: Record<string, Partial<Extra>>, owner = 'Umpty'): Built | undefined {
  return parseBuilt({ version: 1, owner, at: '2026-12-27T18:00:00Z', repositories });
}

const none = new Set<string>();

test('sorts repositories into kinds', () => {
  const names = ['done', 'busy', 'old', '.github', 'homebrew-tap', 'base'];
  const repositories = [
    ...names.map((name) => repository({ name })),
    repository({ name: 'start', template: true }),
    repository({ name: 'copy', fork: true }),
    repository({ name: 'gone', fork: true, archived: true }),
    repository({ name: 'new' }),
  ].map((one) => (one.name === 'old' ? { ...one, pushedAt: Date.now() - year } : one));
  const file = built({ done: { version: '1.0' }, busy: {}, old: {}, copy: { version: '2.0' } });
  const roll = makeRoll(numbers({ repositories }), file, new Set(['umpty/base']));
  expect(roll.rows.map(({ kind }) => kind)).toEqual([
    'released',
    'progress',
    'other',
    'shared',
    'shared',
    'shared',
    'shared',
    'fork',
    'archived',
    'other',
  ]);
  expect(roll.totals.released).toBe(1);
});

test('tells issues from pull requests', () => {
  const repositories = [repository({ open: 5 }), repository({ name: 'two', open: 1 })];
  const roll = makeRoll(
    numbers({ repositories, pulls: { total: 2, each: new Map([['one', 2]]) } }),
    undefined,
    none,
  );
  expect(roll.rows.map(({ pulls, issues }) => [pulls, issues])).toEqual([
    [2, 3],
    [0, 1],
  ]);
  expect(roll.totals).toMatchObject({ pulls: 2, issues: 4, open: 6 });
});

test('never has a negative number when two answers disagree', () => {
  const pulls = { total: 3, each: new Map([['one', 3]]) };
  const roll = makeRoll(numbers({ pulls }), undefined, none);
  expect(roll.rows[0]).toMatchObject({ pulls: 0, issues: 0 });
});

test('has totals without a number for each repository', () => {
  const repositories = [repository({ open: 900 })];
  const pulls = { total: 400, each: undefined };
  const roll = makeRoll(numbers({ repositories, pulls }), undefined, none);
  expect(roll.split).toBe(false);
  expect(roll.totals).toMatchObject({ pulls: 400, issues: 500 });
});

test('does not subtract the pull requests of all from the issues of some', () => {
  const pulls = { total: 400, each: undefined };
  const roll = makeRoll(numbers({ pulls, more: { total: 2000 } }), undefined, none);
  expect(roll.totals).toMatchObject({ pulls: undefined, issues: undefined, open: 0 });
});

test('has no numbers of the workflow without its file, or with that of another owner', () => {
  for (const file of [undefined, built({ one: { commits: 1, version: '1' } }, 'other')]) {
    const roll = makeRoll(numbers(), file, none);
    expect(roll.built).toBeUndefined();
    expect(roll.checked).toBe(false);
    expect(roll.totals).toMatchObject({
      released: undefined,
      commits: undefined,
      failing: undefined,
    });
  }
});

test('adds nothing that GitHub does not show to everybody', () => {
  const file = built({ one: { commits: 2 }, secret: { commits: 7, checks: 'failing' } });
  const roll = makeRoll(numbers(), file, none);
  expect(roll.rows).toHaveLength(1);
  expect(roll.totals.commits).toBe(2);
});

test('says nothing about failing checks when none could be read', () => {
  const roll = makeRoll(numbers(), built({ one: { checks: 'unknown' } }), none);
  expect(roll.totals.failing).toBeUndefined();
  expect(makeRoll(numbers(), built({ one: { checks: 'none' } }), none).totals.failing).toBe(0);
});

test('a name that every object knows is only a name', () => {
  const names = ['constructor', 'toString', 'valueOf', '__proto__'];
  const repositories = names.map((name) => repository({ name, open: 2 }));
  const pulls = { total: 1, each: new Map([['constructor', 1]]) };
  const roll = makeRoll(numbers({ repositories, pulls }), built({}), none);
  expect(roll.rows.map((row) => row.pulls)).toEqual([1, 0, 0, 0]);
  expect(roll.totals).toMatchObject({ pulls: 1, issues: 7 });
});

test('leaves the commits of a fork out of the total', () => {
  const repositories = [repository(), repository({ name: 'copy', fork: true })];
  const file = built({ one: { commits: 2 }, copy: { commits: 90_000 } });
  expect(makeRoll(numbers({ repositories }), file, none).totals.commits).toBe(2);
});
