import { age } from './age.ts';
import type { Marks } from './marks.ts';
import { find } from './page.ts';
import type { Roll, Row } from './roll.ts';

const states = {
  passing: 'Passing',
  failing: 'Failing',
  running: 'Running',
  none: '',
  unknown: 'Unknown',
} as const;

const numbers = new Intl.NumberFormat('en');

type Line = { readonly element: HTMLTableRowElement; drawn: string; picture: string | undefined };

/** The table of repositories. A row keeps its elements, so nothing flickers when numbers change. */
export class Table {
  readonly #template = find('#row', HTMLTemplateElement);
  readonly #table = find('#repositories', HTMLTableElement);
  readonly #body = find('#repositories > tbody', HTMLTableSectionElement);
  readonly #lines = new Map<string, Line>();
  readonly #marks: Marks;
  readonly #found: () => void;

  constructor(marks: Marks, found: () => void) {
    this.#marks = marks;
    this.#found = found;
  }

  draw(roll: Roll, rows: readonly Row[]): void {
    this.#table.toggleAttribute('data-versions', roll.built !== undefined);
    this.#table.toggleAttribute('data-checks', roll.checked);
    this.#table.toggleAttribute('data-split', roll.split);
    const elements = rows.map((row) => this.#line(roll, row));
    const current = [...this.#body.children];
    if (elements.length !== current.length || elements.some((one, at) => one !== current[at])) {
      const focused = document.activeElement;
      this.#body.replaceChildren(...elements);
      if (focused instanceof HTMLElement && this.#body.contains(focused)) {
        focused.focus({ preventScroll: true });
      }
    }
    this.tick();
  }

  /** Brings the ages up to date. */
  tick(): void {
    const now = Date.now();
    for (const element of this.#body.querySelectorAll<HTMLTimeElement>('time[datetime]')) {
      const text = age(Date.parse(element.dateTime), now);
      if (element.textContent !== text) {
        element.textContent = text;
      }
    }
  }

  #line(roll: Roll, row: Row): HTMLTableRowElement {
    const line = this.#lines.get(row.name) ?? this.#make(roll.owner, row);
    const drawn = JSON.stringify(row);
    if (line.drawn !== drawn) {
      this.#fill(line.element, row);
      line.drawn = drawn;
    }
    const address = this.#marks.address(roll.owner, row, roll.built !== undefined);
    if (address !== undefined && address !== line.picture) {
      line.picture = address;
      this.#show(line.element, address);
    }
    return line.element;
  }

  #make(owner: string, row: Row): Line {
    const copy = this.#template.content.cloneNode(true);
    if (!(copy instanceof DocumentFragment)) {
      throw new Error('the row of the page is empty');
    }
    const element = find('tr', HTMLTableRowElement, copy);
    const link = find('a', HTMLAnchorElement, element);
    link.href = `https://github.com/${owner}/${row.name}`;
    find('b', HTMLElement, element).textContent = row.name;
    const letter = /[a-z0-9]/i.exec(row.name)?.[0] ?? '-';
    find('.letter', HTMLElement, element).textContent = letter.toUpperCase();
    const line = { element, drawn: '', picture: undefined };
    this.#lines.set(row.name, line);
    return line;
  }

  #fill(element: HTMLTableRowElement, row: Row): void {
    const set = (selector: string, text: string) => {
      find(selector, HTMLElement, element).textContent = text;
    };
    const count = (selector: string, value: number | undefined) => {
      set(selector, value === undefined ? '' : numbers.format(value));
      find(selector, HTMLElement, element).toggleAttribute('data-zero', (value ?? 0) === 0);
    };
    const about = find('.about', HTMLElement, element);
    about.textContent = row.description;
    about.title = row.description;
    set('.language', row.language);
    const version = find('.version', HTMLElement, element);
    version.textContent = row.extra?.version ?? '';
    version.title = version.textContent;
    count('.pulls', row.pulls);
    count('.issues', row.issues);
    count('.open', row.open);
    count('.stars', row.stars);
    set('.checks', row.extra === undefined ? '' : states[row.extra.checks]);
    element.toggleAttribute('data-failing', row.extra?.checks === 'failing');
    const time = find('time', HTMLTimeElement, element);
    if (row.pushedAt === undefined) {
      time.hidden = true;
    } else {
      const pushed = new Date(row.pushedAt);
      time.hidden = false;
      time.dateTime = pushed.toISOString();
      time.title = pushed.toLocaleString();
    }
  }

  #show(element: HTMLTableRowElement, address: string): void {
    const place = find('.mark', HTMLElement, element);
    const image = document.createElement('img');
    image.alt = '';
    image.width = 28;
    image.height = 28;
    image.loading = 'lazy';
    image.addEventListener('load', () => {
      place.toggleAttribute('data-shown', true);
      if (this.#marks.found(address)) {
        this.#found();
      }
    });
    image.addEventListener('error', () => {
      image.remove();
      this.#marks.missing(address);
    });
    image.src = address;
    for (const old of place.querySelectorAll('img')) {
      old.remove();
    }
    place.append(image);
  }
}
