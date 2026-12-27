type Kind<T extends Element> = new () => T;

/** The one element with a selector. A page without it is a mistake in the page. */
export function find<T extends Element>(
  selector: string,
  type: Kind<T>,
  root: ParentNode = document,
): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`the page has no ${selector}`);
  }
  return element;
}

export function findAll<T extends Element>(selector: string, type: Kind<T>): T[] {
  return [...document.querySelectorAll(selector)].filter(
    (element): element is T => element instanceof type,
  );
}
