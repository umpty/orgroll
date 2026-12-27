import { isLogin } from './owner.ts';
import { isName } from './repository.ts';
import { count, fields, isFields, text, time } from './value.ts';

const checks = ['passing', 'failing', 'running', 'none', 'unknown'] as const;
const longestVersion = 60;

type Checks = (typeof checks)[number];

export type Extra = {
  readonly version: string;
  readonly commits: number | undefined;
  readonly checks: Checks;
  /** The picture itself, or that there is one which is too large for the file. */
  readonly mark: string | boolean;
};

/** What the workflow of the site read, because it takes a request for each repository. */
export type Built = {
  readonly owner: string;
  readonly at: number;
  readonly each: ReadonlyMap<string, Extra>;
};

function parseExtra(value: unknown): Extra {
  const found = fields(value);
  const mark = found['mark'];
  return {
    version: text(found['version'], longestVersion).replace(/^v(?=\d)/, ''),
    commits: count(found['commits']),
    checks: checks.find((state) => state === found['checks']) ?? 'unknown',
    mark: typeof mark === 'string' ? mark : mark === true,
  };
}

export function parseBuilt(value: unknown): Built | undefined {
  const found = fields(value);
  const at = time(found['at']);
  const { owner, repositories } = found;
  if (
    found['version'] !== 1 ||
    typeof owner !== 'string' ||
    !isLogin(owner) ||
    at === undefined ||
    !isFields(repositories)
  ) {
    return undefined;
  }
  const each = Object.entries(repositories).filter(([name]) => isName(name));
  return { owner, at, each: new Map(each.map(([name, extra]) => [name, parseExtra(extra)])) };
}

/** Reads the file that the workflow wrote. A site without the workflow has an empty one. */
export async function readBuilt(address: string): Promise<Built | undefined> {
  try {
    const response = await fetch(address, { cache: 'no-cache' });
    return response.ok ? parseBuilt(await response.json()) : undefined;
  } catch {
    return undefined;
  }
}
