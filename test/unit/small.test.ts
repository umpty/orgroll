import { expect, test } from 'vitest';
import { isLight, luminance, mainColour, readAccent } from '../../src/accent.ts';
import { age, clock } from '../../src/age.ts';
import { Marks } from '../../src/marks.ts';
import { find } from '../../src/page.ts';
import { makeRoll, type Row } from '../../src/roll.ts';
import { numbers, repository } from './answers.ts';

const minute = 60_000;
const day = 24 * 60 * minute;

test.each([
  [-5 * minute, 'just now'],
  [59_999, 'just now'],
  [minute, '1 min ago'],
  [60 * minute, '1 h ago'],
  [day, '1 d ago'],
  [59 * day, '59 d ago'],
  [61 * day, '2 mo ago'],
  [800 * day, '2 y ago'],
])('%d ms is %s', (passed, expected) => {
  expect(age(1e12, 1e12 + passed)).toBe(expected);
});

test('tells the time of the day', () => {
  expect(clock(new Date(2026, 0, 1, 14, 32).getTime())).toMatch(/32/);
});

function pixels(...colours: number[][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colours.flat());
}

test('takes the colour there is most of', () => {
  const yellow = [255, 214, 10, 255];
  const black = [17, 17, 17, 255];
  expect(mainColour(pixels(black, black, black, yellow, yellow, [0, 0, 255, 255]))).toEqual([
    255, 214, 10,
  ]);
});

test('finds no colour in grey, or in what cannot be seen', () => {
  expect(
    mainColour(pixels([0, 0, 0, 255], [255, 255, 255, 255], [90, 90, 92, 255])),
  ).toBeUndefined();
  expect(mainColour(pixels([255, 0, 0, 10]))).toBeUndefined();
  expect(readAccent(new Image())).toBeUndefined();
});

test('lifts a colour that would vanish on the dark page', () => {
  const colour = mainColour(pixels([0, 0, 90, 255])) ?? [0, 0, 0];
  expect(luminance(colour)).toBeGreaterThanOrEqual(0.08);
  expect(isLight(colour)).toBe(false);
  expect(isLight([255, 214, 10])).toBe(true);
});

function rows(count: number): readonly Row[] {
  const repositories = Array.from({ length: count }, (_, at) => repository({ name: `r${at}` }));
  return makeRoll(numbers({ repositories }), undefined, new Set()).rows;
}

test('tries eight pictures, and the rest only when one was found', () => {
  const marks = new Marks();
  const ask = () => rows(20).flatMap((row) => marks.address('umpty', row, false) ?? []);
  const first = ask();
  expect(first).toHaveLength(8);
  marks.missing(first[0] ?? '');
  expect(ask()).toHaveLength(0);
  expect(marks.found(first[1] ?? '')).toBe(true);
  expect(marks.found(first[2] ?? '')).toBe(false);
  expect(ask()).toHaveLength(19);
});

test('believes the file about pictures', () => {
  const marks = new Marks();
  const [row] = rows(1);
  if (row === undefined) {
    throw new Error('there is no row');
  }
  const extra = { version: '', commits: 0, checks: 'none' } as const;
  expect(marks.address('umpty', { ...row, extra: { ...extra, mark: '<svg>#' } }, true)).toBe(
    'data:image/svg+xml,%3Csvg%3E%23',
  );
  expect(marks.found('data:image/svg+xml,x')).toBe(false);
  expect(marks.address('umpty', { ...row, extra: { ...extra, mark: true } }, true)).toMatch(
    /^https/,
  );
  expect(
    marks.address('umpty', { ...row, extra: { ...extra, mark: false } }, true),
  ).toBeUndefined();
});

test('names what the page lacks', () => {
  expect(() => find('#lost', HTMLElement)).toThrow('the page has no #lost');
});
