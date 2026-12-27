import { expect, test } from 'vitest';
import { askedOwner, fallbackOwner, isLogin, knownOwner } from '../../src/owner.ts';

const nothing = { search: '', hostname: 'localhost', named: '' };

test.each([
  ['the address of Pages', { hostname: 'acme.github.io' }, 'acme'],
  ['an address in capitals', { hostname: 'ACME.GitHub.io' }, 'acme'],
  [
    'the head of the page before the address',
    { hostname: 'acme.github.io', named: ' other ' },
    'other',
  ],
  ['the query before everything', { hostname: 'a.github.io', named: 'b', search: '?org=c' }, 'c'],
  ['nothing on another domain', { hostname: 'example.com' }, undefined],
  ['nothing on a deeper name', { hostname: 'a.b.github.io' }, undefined],
  ['nothing on a name that only ends the same', { hostname: 'evilgithub.io' }, undefined],
  ['an empty query as no query', { hostname: 'acme.github.io', search: '?org=' }, 'acme'],
])('takes %s', (_, clues, owner) => {
  expect(knownOwner({ ...nothing, ...clues })).toBe(owner);
});

test('falls back to the build and then to the example', () => {
  expect(fallbackOwner('acme')).toBe('acme');
  expect(fallbackOwner(undefined)).toBe('umpty');
});

test.each(['a', 'umpty', 'A-1', 'name_corp', 'a'.repeat(39)])('accepts the login %s', (name) => {
  expect(isLogin(name)).toBe(true);
});

test.each(['', '-a', 'a b', 'a/b', '../x', 'a?b', 'a+is:private', 'a'.repeat(40), 'é'])(
  'refuses %s as a login',
  (name) => {
    expect(isLogin(name)).toBe(false);
  },
);

test('keeps a refused name readable and short', () => {
  expect(askedOwner(`?org=${encodeURIComponent(`a\u202eb${'c'.repeat(100)}`)}`)).toHaveLength(60);
  expect(askedOwner(`?org=${encodeURIComponent('a\u202eb')}`)).toBe('a b');
});
