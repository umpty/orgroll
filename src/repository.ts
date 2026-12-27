import { count, fields, list, text, time } from './value.ts';

const names = /^[A-Za-z0-9._-]{1,100}$/;
const longestDescription = 400;
const longestWord = 60;
const mostTopics = 30;

export type Repository = {
  readonly name: string;
  readonly description: string;
  readonly language: string;
  readonly topics: readonly string[];
  readonly stars: number;
  /** Issues and pull requests together, the way GitHub counts them. */
  readonly open: number;
  readonly pushedAt: number | undefined;
  readonly fork: boolean;
  readonly archived: boolean;
  readonly template: boolean;
};

export function isName(value: unknown): value is string {
  return typeof value === 'string' && names.test(value);
}

/** Reads one repository from an answer of GitHub. What is not public, or not certainly so, is nothing. */
export function parseRepository(value: unknown): Repository | undefined {
  const found = fields(value);
  const name = found['name'];
  if (!isName(name) || found['private'] !== false) {
    return undefined;
  }
  return {
    name,
    description: text(found['description'], longestDescription),
    language: text(found['language'], longestWord),
    topics: list(found['topics'])
      .slice(0, mostTopics)
      .map((topic) => text(topic, longestWord)),
    stars: count(found['stargazers_count']) ?? 0,
    open: count(found['open_issues_count']) ?? 0,
    pushedAt: time(found['pushed_at']),
    fork: found['fork'] === true,
    archived: found['archived'] === true,
    template: found['is_template'] === true,
  };
}
