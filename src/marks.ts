import type { Row } from './roll.ts';

const tries = 8;

/**
 * Finds the pictures of the repositories. Where no file says which ones have a picture, the first
 * few are tried, and the rest only when one of those has it.
 */
export class Marks {
  readonly #missing = new Set<string>();
  #asked = 0;
  #found = false;

  address(owner: string, row: Row, built: boolean): string | undefined {
    const mark = row.extra?.mark;
    if (typeof mark === 'string') {
      return `data:image/svg+xml,${encodeURIComponent(mark)}`;
    }
    const address = `https://raw.githubusercontent.com/${owner}/${row.name}/HEAD/.github/logo.svg`;
    if (this.#missing.has(address) || (built && mark !== true)) {
      return undefined;
    }
    if (mark === true || this.#found) {
      return address;
    }
    this.#asked += 1;
    return this.#asked > tries ? undefined : address;
  }

  /** Returns true for the first picture that was found: the other repositories may have one too. */
  found(address: string): boolean {
    const first = !this.#found && !address.startsWith('data:');
    this.#found ||= first;
    return first;
  }

  missing(address: string): void {
    this.#missing.add(address);
  }
}
