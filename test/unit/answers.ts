import type { Numbers } from '../../src/github.ts';
import type { Repository } from '../../src/repository.ts';

export function repository(changes: Partial<Repository> = {}): Repository {
  return {
    name: 'one',
    description: 'Does one thing',
    language: 'Rust',
    topics: [],
    stars: 0,
    open: 0,
    pushedAt: Date.now(),
    fork: false,
    archived: false,
    template: false,
    ...changes,
  };
}

export function numbers(changes: Partial<Numbers> = {}): Numbers {
  return {
    owner: 'umpty',
    id: 1,
    repositories: [repository()],
    more: undefined,
    pulls: { total: 0, each: new Map() },
    pages: 1,
    rest: undefined,
    ...changes,
  };
}

/** A repository in the words of GitHub. */
export function raw(name: string, changes: object = {}): object {
  return {
    name,
    private: false,
    owner: { login: 'Umpty', id: 1 },
    description: null,
    language: null,
    topics: [],
    stargazers_count: 0,
    open_issues_count: 0,
    pushed_at: '2026-12-27T18:00:00Z',
    fork: false,
    archived: false,
    is_template: false,
    ...changes,
  };
}
