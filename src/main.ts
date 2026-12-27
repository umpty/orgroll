import { isLight, readAccent } from './accent.ts';
import { age, clock } from './age.ts';
import { readBuilt } from './built.ts';
import { type Choice, choose, type Order, orders, readChoice, writeChoice } from './choice.ts';
import { Marks } from './marks.ts';
import { fallbackOwner, isLogin, knownOwner } from './owner.ts';
import { find, findAll } from './page.ts';
import { type News, Refresher } from './refresh.ts';
import { kinds, makeRoll, type Roll, type Totals } from './roll.ts';
import { Table } from './table.ts';

const fresh = 3 * 60_000;
const second = 1000;
// The workflow writes its file every half hour.
const outdated = 30 * 60_000;

const numbers = new Intl.NumberFormat('en');
const title = find('#title', HTMLHeadingElement);
const home = find('#home', HTMLAnchorElement);
const picture = find('#picture', HTMLDivElement);
const state = find('#state', HTMLParagraphElement);
const extraState = find('#extra-state', HTMLParagraphElement);
const alarm = find('#alarm', HTMLParagraphElement);
const problem = find('#problem', HTMLElement);
const problemTitle = find('#problem-title', HTMLHeadingElement);
const other = find('#other', HTMLFormElement);
const otherName = find('#other-name', HTMLInputElement);
const overview = find('#overview', HTMLElement);
const search = find('#search', HTMLInputElement);
const sort = find('#sort', HTMLSelectElement);
const nothing = find('#nothing', HTMLElement);
const nothingTitle = find('#nothing-title', HTMLParagraphElement);
const nothingReset = find('#nothing-reset', HTMLButtonElement);
const filters = findAll('[data-show]', HTMLButtonElement);
const heads = findAll('[data-order]', HTMLButtonElement);
const turn = find('#turn', HTMLButtonElement);
const counted = find('#found', HTMLParagraphElement);
const retries = findAll('.retry', HTMLButtonElement);

const shared = new Set(meta('shared').toLowerCase().split(/\s+/).filter(Boolean));

let choice = readChoice(location.search);
let news: News = { kept: undefined, problem: undefined, busy: true };
let roll: Roll | undefined;
let pictured = '';
let built = readBuilt('./data.json');

const table = new Table(new Marks(), () => showRows());

function meta(name: string): string {
  return find(`meta[name="${name}"]`, HTMLMetaElement).content;
}

function showOwner(name: string): void {
  title.textContent = name;
  document.title = name;
  home.href = `https://github.com/${encodeURIComponent(name)}`;
}

function showPicture(id: number): void {
  const address = `https://avatars.githubusercontent.com/u/${id}?s=80`;
  if (address === pictured) {
    return;
  }
  pictured = address;
  const image = new Image(40, 40);
  image.alt = '';
  image.crossOrigin = 'anonymous';
  image.addEventListener('load', () => {
    picture.replaceChildren(image);
    picture.hidden = false;
    const accent = readAccent(image);
    if (accent !== undefined) {
      const { style, dataset } = document.documentElement;
      style.setProperty('--accent', `rgb(${accent.join(' ')})`);
      dataset['accent'] = isLight(accent) ? 'light' : 'dark';
    }
  });
  image.src = address;
  const icon = find('link[rel="icon"]', HTMLLinkElement);
  icon.removeAttribute('type');
  icon.href = address;
}

function showTotals(
  totals: Totals,
  more: { readonly total: number | undefined } | undefined,
): void {
  const values = {
    ...totals,
    repositories: more?.total ?? totals.repositories,
    open: totals.pulls === undefined ? totals.open : undefined,
  };
  for (const [name, value] of Object.entries(values)) {
    const figure = find(`#total-${name}`, HTMLElement);
    figure.textContent = value === undefined ? '' : numbers.format(value);
    figure.closest('div')?.toggleAttribute('hidden', value === undefined);
  }
  find('#total-failing', HTMLElement).toggleAttribute('data-bad', (totals.failing ?? 0) > 0);
}

function showFilters({ rows }: Roll): void {
  for (const button of filters) {
    const kind = kinds.find((one) => one === button.dataset['show']);
    const amount =
      kind === undefined ? rows.length : rows.filter((row) => row.kind === kind).length;
    button.setAttribute('aria-pressed', String(choice.show === kind));
    button.hidden = kind !== undefined && amount === 0 && choice.show !== kind;
    find('span', HTMLSpanElement, button).textContent = numbers.format(amount);
  }
}

function usableOrder(split: boolean, checked: boolean): Order {
  const { order } = choice;
  if (order === 'checks') {
    return checked ? order : 'pushed';
  }
  if (order === 'pulls' || order === 'issues') {
    return split ? order : 'open';
  }
  return order === 'open' && split ? 'pulls' : order;
}

function showOrder({ split, checked }: Roll, order: Order): void {
  for (const button of heads) {
    const active = button.dataset['order'] === order;
    const up = (order === 'name' || order === 'language') !== choice.reversed;
    const head = button.closest('th');
    if (active) {
      head?.setAttribute('aria-sort', up ? 'ascending' : 'descending');
    } else {
      head?.removeAttribute('aria-sort');
    }
  }
  for (const option of sort.options) {
    option.hidden =
      (option.value === 'checks' && !checked) ||
      (['pulls', 'issues'].includes(option.value) && !split) ||
      (option.value === 'open' && split);
    option.disabled = option.hidden;
  }
  sort.value = order;
  turn.setAttribute('aria-pressed', String(choice.reversed));
}

function showRows(): void {
  if (roll === undefined) {
    return;
  }
  const order = usableOrder(roll.split, roll.checked);
  const rows = choose(roll.rows, { ...choice, order });
  showFilters(roll);
  showOrder(roll, order);
  table.draw(roll, rows);
  const empty = roll.rows.length === 0;
  nothing.hidden = rows.length > 0;
  nothingTitle.textContent = empty ? 'No public repositories' : 'Nothing found';
  nothingReset.hidden = empty;
  find('#repositories', HTMLElement).hidden = rows.length === 0;
}

function describe({ kept, busy, problem: found }: News): string {
  if (kept === undefined) {
    return busy ? 'Loading' : '';
  }
  const old = Date.now() - kept.at >= fresh;
  if (old || (found !== undefined && found.reason !== 'near')) {
    return `${busy ? 'Updating, numbers' : 'Numbers'} from ${age(kept.at, Date.now())}`;
  }
  return 'Live from GitHub';
}

function explain({ problem: found }: News): string {
  switch (found?.reason) {
    case 'near':
      return `GitHub's limit is near, goes on at ${clock(found.until)}`;
    case 'limit':
      return `GitHub's limit is reached, goes on at ${clock(found.until)}`;
    case 'offline':
      return 'No connection to GitHub';
    case 'broken':
      return 'GitHub gave no usable answer';
    default:
      return '';
  }
}

function put(element: HTMLElement, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

function showState(): void {
  const lines = [];
  const more = news.kept?.numbers.more;
  if (more !== undefined && roll !== undefined) {
    lines.push(`Only the ${numbers.format(roll.rows.length)} repositories pushed last`);
  }
  if (roll?.built !== undefined) {
    lines.push(`Checks, versions and commits read ${age(roll.built.at, Date.now())}`);
  }
  const focused = retries.some((button) => button === document.activeElement);
  put(state, describe(news));
  put(extraState, lines.join('. '));
  put(alarm, news.kept === undefined ? '' : explain(news));
  for (const button of retries) {
    button.hidden = !['offline', 'broken'].includes(news.problem?.reason ?? '');
    // A button that is really disabled would lose the focus of the keyboard.
    button.setAttribute('aria-disabled', String(news.busy));
  }
  if (focused && retries.every((button) => button.closest('[hidden]') !== null)) {
    title.focus();
  }
}

function showProblem(text: string, askAnother: boolean): void {
  problem.hidden = false;
  overview.hidden = true;
  put(problemTitle, text);
  other.hidden = !askAnother;
}

async function show(latest: News): Promise<void> {
  news = latest;
  const known = await built;
  if (latest.busy && known !== undefined && Date.now() - known.at > outdated) {
    built = readBuilt('./data.json').then((found) => found ?? known);
  }
  const file = await built;
  if (news !== latest) {
    return;
  }
  const { kept, problem: found } = latest;
  if (found?.reason === 'missing') {
    showProblem(`GitHub knows no ${title.textContent}`, true);
  } else if (kept === undefined && found !== undefined) {
    showProblem(explain(latest), false);
  } else {
    problem.hidden = true;
    overview.hidden = false;
  }
  if (kept !== undefined) {
    roll = makeRoll(kept.numbers, file, shared);
    showOwner(roll.owner);
    if (kept.numbers.id !== undefined) {
      showPicture(kept.numbers.id);
    }
    showTotals(roll.totals, kept.numbers.more);
    showRows();
  }
  overview.setAttribute('aria-busy', String(kept === undefined));
  showState();
}

function change(changed: Partial<Choice>): void {
  choice = { ...choice, ...changed };
  history.replaceState(null, '', `${location.pathname}${writeChoice(location.search, choice)}`);
  showRows();
  const rows = document.querySelectorAll('#repositories > tbody > tr').length;
  put(counted, rows === 1 ? '1 repository' : `${numbers.format(rows)} repositories`);
}

function listen(): void {
  search.value = choice.search;
  search.addEventListener('input', () => change({ search: search.value }));
  for (const button of filters) {
    const show = kinds.find((kind) => kind === button.dataset['show']);
    button.addEventListener('click', () => change({ show }));
  }
  for (const button of heads) {
    const order = orders.find((one) => one === button.dataset['order']) ?? 'pushed';
    button.addEventListener('click', () => {
      const active = button.closest('th')?.hasAttribute('aria-sort') ?? false;
      change({ order, reversed: active && !choice.reversed });
    });
  }
  sort.addEventListener('change', () => {
    change({ order: orders.find((one) => one === sort.value) ?? 'pushed', reversed: false });
  });
  turn.addEventListener('click', () => change({ reversed: !choice.reversed }));
  nothingReset.addEventListener('click', () => {
    search.value = '';
    change({ show: undefined, search: '' });
    search.focus();
  });
  other.addEventListener('submit', (event) => {
    event.preventDefault();
    location.search = `?org=${encodeURIComponent(otherName.value.trim())}`;
  });
}

async function start(): Promise<void> {
  listen();
  const { hostname, search: query } = location;
  const known = knownOwner({ search: query, hostname, named: meta('owner') });
  const owner = known ?? fallbackOwner((await built)?.owner, hostname);
  if (owner === undefined || !isLogin(owner)) {
    news = { kept: undefined, problem: undefined, busy: false };
    showProblem(owner === undefined ? 'Choose an organization' : 'Not a name on GitHub', true);
    showState();
    return;
  }
  showOwner(owner);
  const refresher = new Refresher(owner, (latest) => void show(latest));
  for (const button of retries) {
    button.addEventListener('click', () => refresher.again());
  }
  refresher.start();
  setInterval(() => {
    showState();
    table.tick();
  }, 30 * second);
}

void start();
