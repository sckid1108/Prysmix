/** Finds the sheets an OpenDocument spreadsheet hides, which SheetJS doesn't say. For a worker, which has no XML parser of its own. */

const ODF = 'urn:oasis:names:tc:opendocument:xmlns:';
const OFFICE = `${ODF}office:1.0`;
const STYLE = `${ODF}style:1.0`;
const TABLE = `${ODF}table:1.0`;

const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescape = (value: string): string => value.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(lt|gt|quot|apos|amp));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
  if (name !== undefined) return ENTITIES[name] ?? whole;
  const code = hex === undefined ? Number(decimal) : parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

/** One start tag: its name with its namespace, its attributes when asked for, and how deep it is, the outermost at 1. */
interface Tag {
  space: string;
  name: string;
  depth: number;
  attribute(space: string, name: string): string | undefined;
}

/** Calls `onStart` for each start tag of an XML part, and `onEnd` with the depth of each element that ends. Throws where it isn't XML. */
function walk(xml: string, onStart: (tag: Tag) => void, onEnd: (depth: number) => void): void {
  const opening = /<([^\s/>"'=<]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/y;
  /** The prefixes in force, with those of the elements outside, from the innermost that has any of its own. */
  const scopes: { depth: number; prefixes: ReadonlyMap<string, string> }[] = [{ depth: 0, prefixes: new Map() }];
  let depth = 0;
  const end = (): void => {
    onEnd(depth);
    if (scopes.at(-1)?.depth === depth) scopes.pop();
    depth -= 1;
  };
  const past = (mark: string, from: number): number => {
    const at = xml.indexOf(mark, from);
    if (at < 0) throw new Error('The XML is cut short.');
    return at + mark.length;
  };
  for (let at = xml.indexOf('<'); at >= 0; at = xml.indexOf('<', at)) {
    if (xml.startsWith('<!--', at)) { at = past('-->', at); continue; }
    if (xml.startsWith('<![CDATA[', at)) { at = past(']]>', at); continue; }
    if (xml[at + 1] === '?') { at = past('?>', at); continue; }
    if (xml[at + 1] === '!') { at = past('>', at); continue; }
    if (xml[at + 1] === '/') {
      if (depth === 0) throw new Error('An element ends that never began.');
      end();
      at = past('>', at);
      continue;
    }
    opening.lastIndex = at;
    const found = opening.exec(xml);
    if (!found) throw new Error('A tag is broken.');
    at = opening.lastIndex;
    const [, whole = '', rest = '', closed] = found;
    depth += 1;
    const pairs = (): [string, string][] => [...rest.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name = '', double, single]) => [name, unescape(double ?? single ?? '')]);
    if (rest.includes('xmlns')) {
      const prefixes = new Map(scopes.at(-1)?.prefixes);
      for (const [name, value] of pairs()) {
        if (name === 'xmlns') prefixes.set('', value);
        else if (name.startsWith('xmlns:')) prefixes.set(name.slice(6), value);
      }
      scopes.push({ depth, prefixes });
    }
    const prefixes = scopes.at(-1)?.prefixes;
    const split = (name: string): [string, string] => {
      const colon = name.indexOf(':');
      return colon < 0 ? ['', name] : [name.slice(0, colon), name.slice(colon + 1)];
    };
    const [prefix, name] = split(whole);
    onStart({
      space: prefixes?.get(prefix) ?? '',
      name,
      depth,
      attribute: (space, wanted) => pairs().find(([each]) => {
        const [own, local] = split(each);
        return local === wanted && own !== '' && prefixes?.get(own) === space;
      })?.[1],
    });
    if (closed) end();
  }
  if (depth !== 0) throw new Error('The XML is cut short.');
}

/** What a sheet's style says: whether it shows (null if it doesn't say), and the style it goes by then. */
interface SheetStyle { display: boolean | null; parent: string | undefined }

function readPart(xml: string, commonOnly: boolean): { styles: Map<string, SheetStyle>; sheets: { name: string; style: string | undefined }[]; isSpreadsheet: boolean } {
  const styles = new Map<string, SheetStyle>();
  const sheets: { name: string; style: string | undefined }[] = [];
  /** The depths of the elements being read that matter: the part's common styles, a sheet's style, and the body. */
  let common = 0;
  let current: { depth: number; style: SheetStyle } | null = null;
  let body = 0;
  let isSpreadsheet = false;
  walk(xml, (tag) => {
    if (tag.space === OFFICE) {
      if (tag.name === 'styles') common = tag.depth;
      if (tag.name === 'spreadsheet') { body = tag.depth; isSpreadsheet = true; }
    } else if (tag.space === STYLE) {
      if (tag.name === 'style' && (!commonOnly || common > 0) && tag.attribute(STYLE, 'family') === 'table') {
        const style: SheetStyle = { display: null, parent: tag.attribute(STYLE, 'parent-style-name') };
        styles.set(tag.attribute(STYLE, 'name') ?? '', style);
        current = { depth: tag.depth, style };
      } else if (tag.name === 'table-properties' && current?.depth === tag.depth - 1) {
        const display = tag.attribute(TABLE, 'display')?.trim();
        if (display !== undefined) current.style.display = display !== 'false';
      }
      // A table in a cell, or in the record of changes, is no sheet.
    } else if (tag.space === TABLE && tag.name === 'table' && body > 0 && tag.depth === body + 1) {
      sheets.push({ name: tag.attribute(TABLE, 'name') ?? '', style: tag.attribute(TABLE, 'style-name') });
    }
  }, (depth) => {
    if (depth === common) common = 0;
    if (depth === body) body = 0;
    if (depth === current?.depth) current = null;
  });
  return { styles, sheets, isSpreadsheet };
}

/**
 * The spreadsheet's sheets in order, and whether each is hidden, from its content.xml and its styles.xml, if it has one.
 * Throws if either can't be read: then nobody can say what is hidden.
 */
export function odsSheets(content: string, common: string | null): { name: string; hidden: boolean }[] {
  const { styles, sheets, isSpreadsheet } = readPart(content, false);
  if (!isSpreadsheet) throw new Error('There is no spreadsheet.');
  const shared = common === null ? new Map<string, SheetStyle>() : readPart(common, true).styles;
  const isHidden = (first: string | undefined): boolean => {
    // A style says it itself, or the one it is based on does.
    const seen = new Set<string>();
    for (let name = first; name !== undefined && !seen.has(name);) {
      seen.add(name);
      const style = styles.get(name) ?? shared.get(name);
      if (!style) return false;
      if (style.display !== null) return !style.display;
      name = style.parent;
    }
    return false;
  };
  return sheets.map(({ name, style }) => ({ name, hidden: isHidden(style) }));
}

/** The names, of those SheetJS gave the sheets, of the ones that are hidden. Throws if one that is can't be told. */
export function hiddenNames(names: readonly string[], sheets: readonly { name: string; hidden: boolean }[]): ReadonlySet<string> {
  // In the same order, so that how a name is written doesn't matter.
  if (names.length === sheets.length) return new Set(names.filter((_, i) => sheets[i]?.hidden));
  const hidden = sheets.filter((sheet) => sheet.hidden).map(({ name }) => name);
  if (!hidden.every((name) => names.includes(name))) throw new Error('A hidden sheet could not be told from the others.');
  return new Set(hidden);
}
