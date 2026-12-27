import type { Numbers } from './github.ts';
import { isName, type Repository } from './repository.ts';
import { count, fields, isFields, list, text } from './value.ts';

const prefix = 'orgroll:numbers:';
const limitKey = 'orgroll:limit';
const version = 2;
const mostOwners = 3;
const longestWait = 2 * 60 * 60 * 1000;

export type Kept = { readonly at: number; readonly numbers: Numbers };

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isRepository(value: unknown): value is Repository {
  const found = fields(value);
  return (
    isName(found['name']) &&
    ['description', 'language'].every((name) => typeof found[name] === 'string') &&
    ['stars', 'open'].every((name) => count(found[name]) !== undefined) &&
    ['fork', 'archived', 'template'].every((name) => typeof found[name] === 'boolean') &&
    Array.isArray(found['topics']) &&
    found['topics'].every((topic) => typeof topic === 'string') &&
    (found['pushedAt'] === undefined || typeof found['pushedAt'] === 'number')
  );
}

function parsePulls(value: unknown): Numbers['pulls'] {
  const { total, each } = fields(value);
  const known = count(total);
  if (known === undefined) {
    return undefined;
  }
  const entries = list(each).flatMap((entry) => {
    const [name, found] = list(entry);
    const pulls = count(found);
    return isName(name) && pulls !== undefined ? [[name, pulls] as const] : [];
  });
  return { total: known, each: Array.isArray(each) ? new Map(entries) : undefined };
}

function parse(value: unknown): Kept | undefined {
  const { version: written, at, numbers } = fields(value);
  const found = fields(numbers);
  const kept = count(at);
  const repositories = list(found['repositories']).filter(isRepository);
  if (
    written !== version ||
    kept === undefined ||
    kept > Date.now() ||
    !Array.isArray(found['repositories']) ||
    repositories.length !== found['repositories'].length
  ) {
    return undefined;
  }
  const { more } = found;
  const rest = count(found['rest']);
  return {
    at: kept,
    numbers: {
      owner: text(found['owner'], 40),
      id: count(found['id']),
      repositories,
      more: isFields(more) ? { total: count(more['total']) } : undefined,
      pulls: parsePulls(found['pulls']),
      pages: count(found['pages']) ?? 1,
      rest: rest !== undefined && rest < Date.now() + longestWait ? rest : undefined,
    },
  };
}

function keyOf(owner: string): string {
  return `${prefix}${owner.toLowerCase()}`;
}

/** The numbers of the last visit, or nothing when they are missing or damaged. */
export function recall(owner: string): Kept | undefined {
  return parse(read(keyOf(owner)));
}

function keptOwners(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(prefix))
      .sort((one, other) => (parse(read(other))?.at ?? 0) - (parse(read(one))?.at ?? 0));
  } catch {
    return [];
  }
}

/** Keeps the numbers for the next visit. Without storage the page works, and asks GitHub more often. */
export function remember({ at, numbers }: Kept): void {
  const key = keyOf(numbers.owner);
  const { pulls } = numbers;
  const kept = pulls && { ...pulls, each: pulls.each && [...pulls.each] };
  const value = { version, at, numbers: { ...numbers, pulls: kept } };
  const written = write(key, value);
  const others = keptOwners().filter((other) => other !== key);
  for (const other of written ? others.slice(mostOwners - 1) : others) {
    localStorage.removeItem(other);
  }
  if (!written) {
    write(key, value);
  }
}

/** The limit belongs to the network and not to one owner, so every tab waits for it. */
export function rememberLimit(until: number): void {
  write(limitKey, until);
}

export function recallLimit(): number {
  const until = count(read(limitKey)) ?? 0;
  return until < Date.now() + longestWait ? until : 0;
}
