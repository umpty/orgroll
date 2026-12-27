import { isName, parseRepository, type Repository } from './repository.ts';
import { count, fields, list, text } from './value.ts';

const api = 'https://api.github.com';
const perPage = 100;
const mostRepositoryPages = 10;
const mostPullPages = 3;
const patience = 20_000;
const minute = 60_000;
// Other pages and programs behind the same address use the same limit, so some of it is left.
const spare = 10;

type Pulls = {
  readonly total: number;
  /** Per repository, or nothing when there are more than were read. */
  readonly each: Readonly<Record<string, number>> | undefined;
};

export type Numbers = {
  readonly owner: string;
  /** The number of the owner, which its picture is found by. */
  readonly id: number | undefined;
  readonly repositories: readonly Repository[];
  /** How many there are when not all of them were read. */
  readonly more: { readonly total: number | undefined } | undefined;
  readonly pulls: Pulls | undefined;
  readonly pages: number;
  /** Set when so few requests are left that the next one has to wait. */
  readonly rest: number | undefined;
};

export type Reason = 'limit' | 'missing' | 'offline' | 'broken';

export class ReadError extends Error {
  readonly reason: Reason;
  readonly until: number;

  constructor(reason: Reason, until = 0, options?: ErrorOptions) {
    super(`GitHub: ${reason}`, options);
    this.reason = reason;
    this.until = until;
  }
}

type Answer = {
  readonly body: unknown;
  readonly lastPage: number;
  readonly remaining: number;
  readonly reset: number;
};

function number(headers: Headers, name: string): number | undefined {
  const value = headers.get(name);
  return value !== null && /^\d{1,12}$/.test(value) ? Number(value) : undefined;
}

/** When a refused request may be asked again, or nothing when it was refused for another reason. */
function waitUntil({ status, headers }: Response): number | undefined {
  if (status !== 403 && status !== 429) {
    return undefined;
  }
  const seconds = number(headers, 'retry-after');
  if (seconds !== undefined) {
    return Date.now() + seconds * 1000;
  }
  if (number(headers, 'x-ratelimit-remaining') === 0) {
    return Math.max((number(headers, 'x-ratelimit-reset') ?? 0) * 1000, Date.now() + minute);
  }
  return status === 429 ? Date.now() + minute : undefined;
}

async function ask(path: string): Promise<Answer> {
  let response: Response;
  let body: unknown;
  try {
    // `no-cache` asks with the ETag of the answer that the browser still has.
    response = await fetch(`${api}/${path}`, {
      cache: 'no-cache',
      credentials: 'omit',
      signal: AbortSignal.timeout(patience),
    });
  } catch (cause) {
    throw new ReadError('offline', 0, { cause });
  }
  const until = waitUntil(response);
  if (until !== undefined) {
    throw new ReadError('limit', until);
  }
  if (response.status === 404) {
    throw new ReadError('missing');
  }
  if (!response.ok) {
    throw new ReadError('broken');
  }
  try {
    body = await response.json();
  } catch (cause) {
    throw new ReadError('broken', 0, { cause });
  }
  const last = /[?&]page=(\d{1,6})[^>]*>;\s*rel="last"/.exec(response.headers.get('link') ?? '');
  return {
    body,
    lastPage: Number(last?.[1] ?? 1),
    remaining: number(response.headers, 'x-ratelimit-remaining') ?? 0,
    reset: (number(response.headers, 'x-ratelimit-reset') ?? 0) * 1000,
  };
}

function numbered(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);
}

function rows({ body }: Answer): readonly unknown[] {
  if (!Array.isArray(body)) {
    throw new ReadError('broken');
  }
  return body;
}

async function readTotal(owner: string): Promise<number | undefined> {
  try {
    const { body } = await ask(`users/${owner}`);
    return count(fields(body)['public_repos']);
  } catch {
    return undefined;
  }
}

function countEach(items: readonly unknown[]): Record<string, number> {
  const each: Record<string, number> = Object.create(null);
  for (const item of items) {
    const name = text(fields(item)['repository_url'], 300).split('/').at(-1);
    if (isName(name)) {
      each[name] = (each[name] ?? 0) + 1;
    }
  }
  return each;
}

/** The open pull requests. GitHub counts these requests apart, so a refusal here leaves the rest alone. */
async function readPulls(owner: string): Promise<Pulls | undefined> {
  const path = `search/issues?q=user:${owner}+is:pr+is:open&per_page=${perPage}`;
  try {
    const first = await ask(path);
    const found = fields(first.body);
    const total = count(found['total_count']);
    if (total === undefined || found['incomplete_results'] !== false) {
      return undefined;
    }
    const pages = Math.ceil(total / perPage);
    if (pages > mostPullPages) {
      return { total, each: undefined };
    }
    const others = await Promise.all(numbered(2, pages).map((page) => ask(`${path}&page=${page}`)));
    const items = [first, ...others].flatMap(({ body }) => list(fields(body)['items']));
    return { total, each: items.length === total ? countEach(items) : undefined };
  } catch {
    return undefined;
  }
}

async function readRepositories(owner: string): Promise<Omit<Numbers, 'pulls'>> {
  const path = `users/${owner}/repos?type=owner&sort=pushed&per_page=${perPage}`;
  const first = await ask(path);
  // One request is kept for the total of an owner with more than is read here.
  const pages = Math.min(first.lastPage, mostRepositoryPages, Math.max(1, first.remaining));
  const others = await Promise.all(numbered(2, pages).map((page) => ask(`${path}&page=${page}`)));
  const answers = [first, ...others];
  const found = answers.flatMap(rows);
  // A push between two requests moves a repository to another page, so it can come twice.
  const each = new Map(
    found.flatMap((row) => {
      const repository = parseRepository(row);
      return repository === undefined ? [] : [[repository.name, repository] as const];
    }),
  );
  const { login, id } = fields(fields(found[0])['owner']);
  const least = answers.reduce((one, other) => (other.remaining < one.remaining ? other : one));
  return {
    owner: typeof login === 'string' && login.toLowerCase() === owner.toLowerCase() ? login : owner,
    id: count(id),
    repositories: [...each.values()],
    more: first.lastPage > pages ? { total: await readTotal(owner) } : undefined,
    pages,
    rest: least.remaining < pages + spare ? least.reset : undefined,
  };
}

/** Reads everything that GitHub tells about the public repositories of one organization or user. */
export async function readNumbers(owner: string): Promise<Numbers> {
  const [found, pulls] = await Promise.all([readRepositories(owner), readPulls(owner)]);
  return { ...found, pulls };
}
