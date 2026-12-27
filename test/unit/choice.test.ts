import { expect, test } from 'vitest';
import { type Choice, choose, orders, readChoice, writeChoice } from '../../src/choice.ts';
import { makeRoll } from '../../src/roll.ts';
import { numbers, repository } from './answers.ts';

const plain: Choice = { show: undefined, search: '', order: 'pushed', reversed: false };

const { rows } = makeRoll(
  numbers({
    repositories: [
      repository({ name: 'b10', pushedAt: 1, stars: 5, open: 3, language: '' }),
      repository({ name: 'b9', pushedAt: 3, topics: ['backup'], open: 9, language: 'Go' }),
      repository({ name: 'A', pushedAt: 2, stars: 5, fork: true, open: 1, language: 'C' }),
    ],
    pulls: { total: 3, each: new Map([['b10', 3]]) },
  }),
  undefined,
  new Set(),
);

const names = (choice: Partial<Choice>) =>
  choose(rows, { ...plain, ...choice }).map(({ name }) => name);

test.each<[Partial<Choice>, string[]]>([
  [{}, ['b9', 'A', 'b10']],
  [{ reversed: true }, ['b10', 'A', 'b9']],
  [{ order: 'name' }, ['A', 'b9', 'b10']],
  [{ order: 'language' }, ['A', 'b9', 'b10']],
  [{ order: 'stars' }, ['A', 'b10', 'b9']],
  [{ order: 'pulls' }, ['b10', 'A', 'b9']],
  [{ order: 'issues' }, ['b9', 'A', 'b10']],
  [{ order: 'open' }, ['b9', 'b10', 'A']],
  [{ order: 'checks' }, ['A', 'b9', 'b10']],
  [{ show: 'fork' }, ['A']],
  [{ search: ' GO  backup ' }, ['b9']],
  [{ search: 'nothing' }, []],
])('chooses %j', (choice, expected) => {
  expect(names(choice)).toEqual(expected);
});

test('a choice survives the address, next to the owner', () => {
  for (const order of orders) {
    const choice: Choice = { show: 'fork', search: 'a & b', order, reversed: true };
    const address = writeChoice('?org=acme', choice);
    expect(readChoice(address)).toEqual(choice);
    expect(new URLSearchParams(address).get('org')).toBe('acme');
  }
});

test('the default leaves the address clean', () => {
  expect(writeChoice('?q=x&show=fork&sort=name&order=reversed', plain)).toBe('');
});

test('ignores what is not a choice', () => {
  expect(readChoice('?show=x&sort=toString&order=1')).toEqual(plain);
  expect(readChoice(`?q=${'a'.repeat(1000)}`).search).toHaveLength(100);
});
