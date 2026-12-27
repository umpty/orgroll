import { type Kind, kinds, type Row } from './roll.ts';

export const orders = [
  'pushed',
  'name',
  'language',
  'pulls',
  'issues',
  'open',
  'stars',
  'checks',
] as const;

export type Order = (typeof orders)[number];

/** What somebody chose to see. It lives in the address, so that it can be shared. */
export type Choice = {
  readonly show: Kind | undefined;
  readonly search: string;
  readonly order: Order;
  readonly reversed: boolean;
};

const longestSearch = 100;
const failing = ['failing', 'running', 'unknown', 'passing', 'none'];
const byName = new Intl.Collator('en', { numeric: true }).compare;

const compare: Readonly<Record<Order, (one: Row, other: Row) => number>> = {
  pushed: (one, other) => (other.pushedAt ?? 0) - (one.pushedAt ?? 0),
  name: (one, other) => byName(one.name, other.name),
  language: (one, other) =>
    Number(one.language === '') - Number(other.language === '') ||
    byName(one.language, other.language),
  pulls: (one, other) => (other.pulls ?? 0) - (one.pulls ?? 0),
  issues: (one, other) => (other.issues ?? 0) - (one.issues ?? 0),
  open: (one, other) => other.open - one.open,
  stars: (one, other) => other.stars - one.stars,
  checks: (one, other) =>
    failing.indexOf(one.extra?.checks ?? 'unknown') -
    failing.indexOf(other.extra?.checks ?? 'unknown'),
};

export function readChoice(address: string): Choice {
  const parameters = new URLSearchParams(address);
  return {
    show: kinds.find((kind) => kind === parameters.get('show')),
    search: (parameters.get('q') ?? '').slice(0, longestSearch),
    order: orders.find((order) => order === parameters.get('sort')) ?? 'pushed',
    reversed: parameters.get('order') === 'reversed',
  };
}

/** Puts a choice into the query of an address, and leaves out what is the default. */
export function writeChoice(address: string, choice: Choice): string {
  const parameters = new URLSearchParams(address);
  const values = {
    show: choice.show ?? '',
    q: choice.search,
    sort: choice.order === 'pushed' ? '' : choice.order,
    order: choice.reversed ? 'reversed' : '',
  };
  for (const [name, value] of Object.entries(values)) {
    if (value === '') {
      parameters.delete(name);
    } else {
      parameters.set(name, value);
    }
  }
  return parameters.size === 0 ? '' : `?${parameters}`;
}

function matches(row: Row, words: readonly string[]): boolean {
  const all = [row.name, row.description, row.language, ...row.topics].join('\n').toLowerCase();
  return words.every((word) => all.includes(word));
}

export function choose(rows: readonly Row[], choice: Choice): readonly Row[] {
  const words = choice.search.toLowerCase().split(/\s+/).filter(Boolean);
  const direction = choice.reversed ? -1 : 1;
  return rows
    .filter((row) => choice.show === undefined || row.kind === choice.show)
    .filter((row) => matches(row, words))
    .sort(
      (one, other) => direction * compare[choice.order](one, other) || compare.name(one, other),
    );
}
