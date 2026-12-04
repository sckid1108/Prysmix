import { KEY_GROUPS, KEY_ROWS, MOUSE_WORDS, type KeyRow } from './keys';

/** The popup's two columns, as the design lays them out. */
const COLUMNS = [KEY_GROUPS.slice(0, 4), KEY_GROUPS.slice(4)];

/** A row's ways to press it: key caps for keys, plain words for the mouse. */
function pressNodes(doc: Document, row: KeyRow): Node[] {
  const nodes: Node[] = [];
  row.press.forEach((parts, way) => {
    if (way > 0) nodes.push(doc.createTextNode(' / '));
    parts.forEach((part, i) => {
      if (i > 0) nodes.push(doc.createTextNode(' + '));
      if (MOUSE_WORDS.has(part)) {
        nodes.push(doc.createTextNode(part));
      } else {
        const cap = doc.createElement('kbd');
        cap.textContent = part;
        nodes.push(cap);
      }
    });
  });
  return nodes;
}

/** Fills `container` with the key table, grouped, built with the DOM. */
export function renderKeyGroups(container: HTMLElement): void {
  const doc = container.ownerDocument;
  const columns = COLUMNS.map((groups) => {
    const column = doc.createElement('div');
    column.className = 'key-column';
    for (const group of groups) {
      const section = doc.createElement('section');
      const heading = doc.createElement('h2');
      heading.textContent = group;
      const list = doc.createElement('dl');
      for (const row of KEY_ROWS.filter((r) => r.group === group)) {
        const item = doc.createElement('div');
        const dt = doc.createElement('dt');
        dt.append(...pressNodes(doc, row));
        const dd = doc.createElement('dd');
        dd.textContent = row.does;
        item.append(dt, dd);
        list.append(item);
      }
      section.append(heading, list);
      column.append(section);
    }
    return column;
  });
  container.replaceChildren(...columns);
}
