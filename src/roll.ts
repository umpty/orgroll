import type { Built, Extra } from './built.ts';
import type { Numbers } from './github.ts';
import type { Repository } from './repository.ts';

const recent = 365 * 24 * 60 * 60 * 1000;

export const kinds = ['released', 'progress', 'shared', 'fork', 'archived', 'other'] as const;

export type Kind = (typeof kinds)[number];

export type Row = Repository & {
  readonly kind: Kind;
  readonly pulls: number | undefined;
  readonly issues: number | undefined;
  readonly extra: Extra | undefined;
};

export type Totals = {
  readonly repositories: number;
  readonly released: number | undefined;
  readonly pulls: number | undefined;
  readonly issues: number | undefined;
  readonly open: number;
  readonly stars: number;
  readonly commits: number | undefined;
  readonly failing: number | undefined;
};

/** Everything on the page, from the live numbers and from the file of the workflow. */
export type Roll = {
  readonly owner: string;
  readonly rows: readonly Row[];
  readonly totals: Totals;
  readonly built: Built | undefined;
  /** Pull requests and issues can be told apart for each repository. */
  readonly split: boolean;
  readonly checked: boolean;
};

function isShared({ name, template }: Repository, owner: string, named: ReadonlySet<string>) {
  return (
    template ||
    name.startsWith('.') ||
    name.startsWith('homebrew-') ||
    named.has(`${owner}/${name}`.toLowerCase())
  );
}

function kindOf(repository: Repository, extra: Extra | undefined, shared: boolean): Kind {
  if (repository.archived) {
    return 'archived';
  }
  if (repository.fork) {
    return 'fork';
  }
  if (shared) {
    return 'shared';
  }
  if (extra === undefined) {
    return 'other';
  }
  if (extra.version !== '') {
    return 'released';
  }
  return Date.now() - (repository.pushedAt ?? 0) < recent ? 'progress' : 'other';
}

function sum(values: readonly number[]): number {
  return values.reduce((one, other) => one + other, 0);
}

function total(rows: readonly Row[], numbers: Numbers, extras: readonly Extra[]): Totals {
  const open = sum(rows.map((row) => row.open));
  const each = numbers.pulls?.each;
  const all = numbers.more === undefined ? numbers.pulls?.total : undefined;
  const pulls = each === undefined ? all : sum(rows.map((row) => row.pulls ?? 0));
  // The commits of a fork are for the most part those of its original.
  const commits = rows.flatMap((row) => (row.fork ? [] : (row.extra?.commits ?? [])));
  const known = extras.filter((extra) => extra.checks !== 'unknown');
  return {
    repositories: rows.length,
    released:
      extras.length === 0 ? undefined : rows.filter((row) => row.kind === 'released').length,
    pulls,
    issues: pulls === undefined ? undefined : Math.max(0, open - pulls),
    open,
    stars: sum(rows.map((row) => row.stars)),
    commits: commits.length === 0 ? undefined : sum(commits),
    failing:
      known.length === 0 ? undefined : known.filter((extra) => extra.checks === 'failing').length,
  };
}

/** Joins the numbers. The file only adds to repositories that GitHub shows to everybody right now. */
export function makeRoll(
  numbers: Numbers,
  file: Built | undefined,
  shared: ReadonlySet<string>,
): Roll {
  const { owner, pulls } = numbers;
  const built = file?.owner.toLowerCase() === owner.toLowerCase() ? file : undefined;
  const rows = numbers.repositories.map((repository): Row => {
    const extra = built?.each.get(repository.name);
    const open = pulls?.each && Math.min(pulls.each.get(repository.name) ?? 0, repository.open);
    return {
      ...repository,
      kind: kindOf(repository, extra, isShared(repository, owner, shared)),
      pulls: open,
      issues: open === undefined ? undefined : repository.open - open,
      extra,
    };
  });
  const extras = rows.flatMap((row) => row.extra ?? []);
  const totals = total(rows, numbers, extras);
  return {
    owner,
    rows,
    totals,
    built: extras.length === 0 ? undefined : built,
    split: pulls?.each !== undefined,
    checked: totals.failing !== undefined,
  };
}
