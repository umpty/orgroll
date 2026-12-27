import { type Numbers, ReadError, type Reason, readNumbers } from './github.ts';
import { type Kept, recall, recallLimit, remember, rememberLimit } from './memory.ts';

const minute = 60_000;
const perPage = 2 * minute;
const retry = 2 * minute;
// A timer that is asked to wait longer than 24 days goes off at once.
const longestSleep = 10 * minute;

/** `near` is a limit that GitHub did not have to name: the page holds back by itself. */
export type Problem = { readonly reason: Reason | 'near'; readonly until: number };

export type News = {
  readonly kept: Kept | undefined;
  readonly problem: Problem | undefined;
  readonly busy: boolean;
};

/** At most 30 requests an hour, half of what GitHub gives to somebody without an account. */
export function interval(numbers: Numbers): number {
  // Asking how many there are takes one more.
  return (Math.max(1, numbers.pages) + (numbers.more === undefined ? 0 : 1)) * perPage;
}

function explain(error: unknown): Problem {
  if (error instanceof ReadError) {
    return { reason: error.reason, until: error.until };
  }
  return { reason: 'broken', until: 0 };
}

/** Keeps the numbers of an owner fresh while the page is visible. */
export class Refresher {
  readonly #owner: string;
  readonly #tell: (news: News) => void;
  #kept: Kept | undefined;
  #problem: Problem | undefined;
  #next = 0;
  #busy = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(owner: string, tell: (news: News) => void) {
    this.#owner = owner;
    this.#tell = tell;
  }

  start(): void {
    document.addEventListener('visibilitychange', () => this.look());
    window.addEventListener('online', () => this.again());
    this.look();
  }

  /** Asks at once, unless GitHub said to wait. */
  again(): void {
    this.#next = 0;
    this.look();
  }

  /** Asks GitHub when it is time for that, and otherwise waits until it is. */
  look(): void {
    clearTimeout(this.#timer);
    if (document.hidden || this.#busy) {
      return;
    }
    this.#adopt();
    const wait = Math.max(this.#next, recallLimit()) - Date.now();
    if (wait > 0) {
      this.#timer = setTimeout(() => this.look(), Math.min(wait, longestSleep));
      this.#say();
      return;
    }
    void this.#read();
  }

  /** Another tab, or the last visit, may have newer numbers. */
  #adopt(): void {
    const found = recall(this.#owner);
    if (found !== undefined && found.at > (this.#kept?.at ?? 0)) {
      this.#keep(found);
    }
    const until = recallLimit();
    if (until > Date.now() && this.#next < Date.now()) {
      this.#problem = { reason: 'limit', until };
    }
  }

  #keep(kept: Kept): void {
    const planned = kept.at + interval(kept.numbers);
    const rest = kept.numbers.rest ?? 0;
    this.#kept = kept;
    this.#problem = rest > planned ? { reason: 'near', until: rest } : undefined;
    this.#next = Math.max(planned, rest);
  }

  async #read(): Promise<void> {
    this.#busy = true;
    this.#say();
    try {
      const numbers = await readNumbers(this.#owner);
      const kept = { at: Date.now(), numbers };
      this.#keep(kept);
      remember(kept);
    } catch (error) {
      this.#problem = explain(error);
      this.#next =
        this.#problem.reason === 'missing' ? Number.POSITIVE_INFINITY : Date.now() + retry;
      if (this.#problem.reason === 'limit') {
        rememberLimit(this.#problem.until);
        this.#next = this.#problem.until;
      }
    }
    this.#busy = false;
    this.#say();
    if (Number.isFinite(this.#next)) {
      this.look();
    }
  }

  #say(): void {
    this.#tell({ kept: this.#kept, problem: this.#problem, busy: this.#busy });
  }
}
