/**
 * Natural, case-insensitive order for file names and paths: `img2` before
 * `img10`, and `B.jpg` alongside `b.jpg`.
 *
 * The backend runs on txiki.js, which has no `Intl`, so nothing here touches
 * `Intl` at import, and sorting falls back to a built-in comparison without it.
 */

type Compare = (a: string, b: string) => number;

const CHUNKS = /\d+|\D+/g;
const DIGIT = /^\d/;

/** Natural, case-insensitive comparison that needs no `Intl`. */
function compareNaturalPlain(a: string, b: string): number {
  const left = a.toLowerCase().match(CHUNKS) ?? [];
  const right = b.toLowerCase().match(CHUNKS) ?? [];
  const shared = Math.min(left.length, right.length);
  for (let i = 0; i < shared; i++) {
    const x = left[i] ?? '';
    const y = right[i] ?? '';
    if (x === y) continue;
    if (DIGIT.test(x) && DIGIT.test(y)) {
      const nx = x.replace(/^0+/, '');
      const ny = y.replace(/^0+/, '');
      if (nx.length !== ny.length) return nx.length - ny.length;
      if (nx !== ny) return nx < ny ? -1 : 1;
      continue;
    }
    return x < y ? -1 : 1;
  }
  return left.length - right.length;
}

let compare: Compare | undefined;

/** Intl.Collator where the runtime has it, the plain comparison otherwise. Built on first use. */
function comparer(): Compare {
  if (!compare) {
    const intl = (globalThis as { Intl?: typeof Intl }).Intl;
    if (intl?.Collator) {
      const collator = new intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
      compare = (a, b) => collator.compare(a, b);
    } else {
      compare = compareNaturalPlain;
    }
  }
  return compare;
}

/** A new array of `items` in the natural, case-insensitive order of their names. Those of one name keep their order. */
export function sortNaturalBy<T>(items: Iterable<T>, nameOf: (item: T) => string): T[] {
  const by = comparer();
  return [...items].sort((a, b) => by(nameOf(a), nameOf(b)));
}

/** A new array of the paths in natural, case-insensitive order. */
export function sortNatural(paths: Iterable<string>): string[] {
  const by = comparer();
  return [...paths].sort(by);
}
