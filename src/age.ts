const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const month = 30 * day;
const year = 365 * day;

/** How long ago something was, short. A clock that runs behind gives the present, not the future. */
export function age(at: number, now: number): string {
  const passed = Math.max(0, now - at);
  const steps = [
    [hour, minute, 'min'],
    [day, hour, 'h'],
    [2 * month, day, 'd'],
    [2 * year, month, 'mo'],
    [Number.POSITIVE_INFINITY, year, 'y'],
  ] as const;
  if (passed < minute) {
    return 'just now';
  }
  const [, size, unit] = steps.find(([limit]) => passed < limit) ?? steps[4];
  return `${Math.floor(passed / size)} ${unit} ago`;
}

export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
