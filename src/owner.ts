import { text } from './value.ts';

const example = 'umpty';
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const login = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/;
const pages = '.github.io';
const longest = 60;

export type Clues = {
  readonly search: string;
  readonly hostname: string;
  /** From the `owner` element in the head of the page. */
  readonly named: string;
};

/** What somebody asked for with `?org=`. An address without it, or with an empty one, asks for nothing. */
export function askedOwner(search: string): string | undefined {
  return text(new URLSearchParams(search).get('org'), longest) || undefined;
}

export function isLogin(name: string): boolean {
  return login.test(name);
}

/** The owner that the address and the page tell, without a request. */
export function knownOwner({ search, hostname, named }: Clues): string | undefined {
  const host = hostname.toLowerCase();
  const own = host.endsWith(pages) ? host.slice(0, -pages.length) : '';
  return askedOwner(search) ?? (named.trim() || (isLogin(own) ? own : undefined));
}

/** Follows the build of the site where nothing else tells. Only this machine gets an example. */
export function fallbackOwner(built: string | undefined, hostname: string): string | undefined {
  return built ?? (local.test(hostname) ? example : undefined);
}
