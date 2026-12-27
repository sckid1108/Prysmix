/**
 * Puts a Word file's parts into the plainer form docx-preview reads. It leaves out the text of what wraps other content in a
 * way it doesn't know: content controls and custom XML around table cells and rows, simple fields, text that was moved,
 * the base text under phonetic guides (ruby), and shapes in a group or with text in them. Each is taken off here, leaving what it holds.
 */
import JSZip from 'jszip';

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const VML = 'urn:schemas-microsoft-com:vml';
const COMPATIBILITY = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
/** The parts with text in them. */
const TEXT_PART = /^word\/(?:document\d*|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
/** Whether a part has any of it: most don't, and are left as they are. */
const WRAPPED = /<(?:\w+:)?(?:sdt|customXml|fldSimple|moveTo|moveFrom|ruby|AlternateContent|group|textbox)[\s>/]|mso-position-/;

const childrenOf = (element: Element, name: string): Element[] => [...element.children].filter(({ localName }) => localName === name);
const unwrap = (element: Element, content: Iterable<Node>): void => { element.replaceWith(...content); };

interface Frame { left: number; top: number; width: number; height: number }
const POINTS: Readonly<Record<string, number>> = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pc: 12, px: 0.75 };
/** A length in points. One with no unit is in the group's own units, so it is given back as it is. */
const points = (value: string | undefined): number => {
  const [, number = '0', unit = ''] = /^\s*(-?[\d.]+)\s*([a-z]*)/i.exec(value ?? '') ?? [];
  return (Number(number) || 0) * (POINTS[unit.toLowerCase()] ?? 1);
};
const pair = (value: string | null, or: number): [number, number] => {
  const [x = '', y = ''] = (value ?? '').split(',');
  return [x.trim() === '' ? or : Number(x) || 0, y.trim() === '' ? or : Number(y) || 0];
};
const stylesOf = (shape: Element): Map<string, string> => new Map((shape.getAttribute('style') ?? '').split(';').flatMap((rule) => {
  const colon = rule.indexOf(':');
  return colon < 0 ? [] : [[rule.slice(0, colon).trim().toLowerCase(), rule.slice(colon + 1).trim()] as const];
}));

/** The shapes in a group, each with its own place on the page rather than one in the group. `kept` is what of the group's style they all have. */
function shapesOf(group: Element, frame: Frame, kept: string): Element[] {
  const [originX, originY] = pair(group.getAttribute('coordorigin'), 0);
  const [unitsX, unitsY] = pair(group.getAttribute('coordsize'), 1000);
  const [scaleX, scaleY] = [frame.width / (unitsX || 1000), frame.height / (unitsY || 1000)];
  return [...group.children].flatMap((child) => {
    if (child.namespaceURI !== VML || !['shape', 'rect', 'roundrect', 'oval', 'group'].includes(child.localName)) return [];
    const style = stylesOf(child);
    const at = (name: string): number => points(style.get(name));
    const place = { left: frame.left + (at('left') - originX) * scaleX, top: frame.top + (at('top') - originY) * scaleY, width: at('width') * scaleX, height: at('height') * scaleY };
    if (child.localName === 'group') return shapesOf(child, place, kept);
    const px = (value: number): string => `${value.toFixed(2)}pt`;
    child.setAttribute('style', `position:absolute;margin-left:${px(place.left)};margin-top:${px(place.top)};width:${px(place.width)};height:${px(place.height)}${kept}`);
    return [child];
  });
}

/** A colour as a page has it: "#156082 [3204]" also says which of the theme's it is. */
const colourOf = (value: string | null, or: string): string => value?.trim().split(' ')[0] || or;
const isOff = (value: string | null): boolean => value === 'f' || value === 'false';

/** Draws the shape under its text: the page leaves out what is in a rectangle or an oval, and draws no others. */
function putTextOver(shape: Element): void {
  const text = childrenOf(shape, 'textbox');
  if (text.length === 0 || childrenOf(shape, 'imagedata').length > 0) return;
  const make = (name: string): Element => shape.ownerDocument.createElementNS(VML, `v:${name}`);
  const [whole, under, line] = [make('shape'), make(shape.localName === 'oval' ? 'oval' : 'rect'), make('stroke')];
  whole.setAttribute('style', shape.getAttribute('style') ?? '');
  under.setAttribute('fillcolor', isOff(shape.getAttribute('filled')) ? 'none' : colourOf(shape.getAttribute('fillcolor'), 'white'));
  if (!isOff(shape.getAttribute('stroked'))) {
    line.setAttribute('color', colourOf(shape.getAttribute('strokecolor'), 'black'));
    under.append(line);
  }
  whole.append(under, ...text);
  shape.replaceWith(whole);
}

/** A page's size and margins, in points. */
interface Paper { width: number; height: number; left: number; top: number; right: number; bottom: number }
const LETTER: Paper = { width: 612, height: 792, left: 72, top: 72, right: 72, bottom: 72 };

/** The paper of the document's last section. Those with several sizes are rare, and only what is placed by the page's edge would be out. */
export function paperOf(xml: string): Paper {
  const last = (tag: string): string => xml.match(new RegExp(`<\\w+:${tag}\\s[^>]*>`, 'g'))?.at(-1) ?? '';
  const [size, margins] = [last('pgSz'), last('pgMar')];
  // Word has them in twentieths of a point.
  const read = (tag: string, name: string, or: number): number => {
    const value = new RegExp(`\\s\\w+:${name}="(-?\\d+)`).exec(tag)?.[1];
    return value === undefined ? or : Math.abs(Number(value)) / 20;
  };
  return {
    width: read(size, 'w', LETTER.width), height: read(size, 'h', LETTER.height),
    left: read(margins, 'left', LETTER.left), top: read(margins, 'top', LETTER.top), right: read(margins, 'right', LETTER.right), bottom: read(margins, 'bottom', LETTER.bottom),
  };
}

/** Where along the page a shape starts, if it is placed from the page's edges or margins; or null if it is placed from the text. */
function alongPage(style: ReadonlyMap<string, string>, paper: Paper, across: boolean): number | null {
  const [way, near, far, start, end, whole] = across
    ? ['horizontal', 'left', 'right', paper.left, paper.right, paper.width] as const
    : ['vertical', 'top', 'bottom', paper.top, paper.bottom, paper.height] as const;
  const areas: Readonly<Record<string, readonly [from: number, size: number]>> = {
    page: [0, whole],
    margin: [start, whole - start - end],
    [`${near}-margin-area`]: [0, start],
    [`${far}-margin-area`]: [whole - end, end],
  };
  const area = areas[style.get(`mso-position-${way}-relative`) ?? ''];
  if (!area) return null;
  const [from, size] = area;
  const spare = size - points(style.get(across ? 'width' : 'height'));
  const share = Number(style.get(`mso-${near}-percent`) ?? 0);
  const side = style.get(`mso-position-${way}`);
  if (share > 0) return from + size * share / 1000;
  if (side === 'center') return from + spare / 2;
  if (side === far || side === 'outside') return from + spare;
  return from + (side === near || side === 'inside' ? 0 : points(style.get(`margin-${near}`)));
}

/** Gives a shape that text goes around its own room, so that it doesn't lie over the text. */
function makeRoom(shape: Element, style: Map<string, string>, paper: Paper): void {
  const wrap = childrenOf(shape, 'wrap')[0]?.getAttribute('type') ?? '';
  if (!['topAndBottom', 'square', 'tight', 'through'].includes(wrap)) return;
  const line = paper.width - paper.left - paper.right;
  const [start, width] = [points(style.get('margin-left')), points(style.get('width'))];
  style.set('position', 'relative');
  // Text goes beside one only if there is a third of the line left for it.
  if (wrap === 'topAndBottom' || width > line * 2 / 3) return;
  const right = start + width / 2 > line / 2;
  style.set('float', right ? 'right' : 'left');
  if (!right) return;
  style.delete('margin-left');
  style.set('margin-right', `${Math.max(0, line - start - width).toFixed(2)}pt`);
}

/** Puts a shape placed by the page there, rather than by the paragraph it hangs from. */
function placeOnPage(shape: Element, paper: Paper): void {
  const style = stylesOf(shape);
  if (style.get('position') !== 'absolute') return;
  // It is placed from the start of the line, even in a paragraph whose text is centred.
  style.set('display', 'block');
  let fromText = true;
  for (const across of [true, false]) {
    const start = alongPage(style, paper, across);
    fromText &&= start === null;
    const near = across ? 'left' : 'top';
    // The page would take a `left` or `top` as from its own edge, whatever the shape is placed from.
    const along = start ?? points(style.get(`margin-${near}`)) + points(style.get(near));
    style.delete(start === null ? near : `margin-${near}`);
    style.set(start === null ? `margin-${near}` : near, `${along.toFixed(2)}pt`);
  }
  if (fromText && shape.localName !== 'group') makeRoom(shape, style, paper);
  shape.setAttribute('style', [...style].map((rule) => rule.join(':')).join(';'));
}

/** Takes a group off, keeping its shapes where they were. It has been placed: by its margins, or by the page. */
function ungroup(group: Element): void {
  const style = stylesOf(group);
  const at = (name: string): number => points(style.get(name));
  const frame = { left: at('margin-left'), top: at('margin-top'), width: at('width'), height: at('height') };
  const kept = ['left', 'top', 'display', 'z-index'].flatMap((name) => style.has(name) ? [`;${name}:${style.get(name) ?? ''}`] : []).join('');
  const shapes = shapesOf(group, frame, kept);
  if (style.get('position') !== 'absolute') {
    // One in the line takes up room there, and its shapes are drawn over that.
    const room = group.ownerDocument.createElementNS(VML, 'v:shape');
    room.setAttribute('style', `width:${String(frame.width)}pt;height:${String(frame.height)}pt`);
    shapes.push(room);
  }
  unwrap(group, shapes);
}

/** The part, plainer; or null if there is nothing to do, or it isn't well formed. */
export function plainPart(xml: string, paper: Paper = LETTER): string | null {
  if (!WRAPPED.test(xml)) return null;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return null;
  // Lists taken first: they are live, and what is unwrapped may hold more of the same.
  const all = (name: string, space = WORD): Element[] => [...doc.getElementsByTagNameNS(space, name)];
  // Moved from here: it shows where it went.
  for (const moved of all('moveFrom')) moved.remove();
  for (const moved of all('moveTo')) {
    // The same word names a paragraph mark that was moved, which holds nothing.
    if (moved.parentElement?.localName === 'rPr') moved.remove();
    else unwrap(moved, [...moved.childNodes]);
  }
  for (const control of all('sdt')) unwrap(control, childrenOf(control, 'sdtContent').flatMap(({ childNodes }) => [...childNodes]));
  for (const custom of all('customXml')) unwrap(custom, [...custom.childNodes].filter((node) => (node as Element).localName !== 'customXmlPr'));
  for (const field of all('fldSimple')) unwrap(field, [...field.childNodes]);
  // A phonetic guide stands in a run, and its base text is runs of its own: they take the run's place.
  for (const guide of all('ruby')) {
    const run = guide.closest('r');
    const base = childrenOf(guide, 'rubyBase').flatMap(({ childNodes }) => [...childNodes]);
    if (run) run.before(...base);
    guide.remove();
  }
  for (const picture of all('pict')) for (const shape of picture.children) if (shape.namespaceURI === VML && shape.hasAttribute('style')) placeOnPage(shape, paper);
  for (const group of all('group', VML)) if (group.parentElement?.localName === 'pict') ungroup(group);
  for (const name of ['shape', 'rect', 'roundrect', 'oval']) for (const shape of all(name, VML)) if (shape.parentElement?.localName === 'pict') putTextOver(shape);
  // A picture may be offered in a form for a Mac, with the plain one to fall back on.
  for (const choice of all('AlternateContent', COMPATIBILITY)) {
    if (choice.parentElement?.localName !== 'pic') continue;
    const [taken = childrenOf(choice, 'Choice')[0]] = childrenOf(choice, 'Fallback');
    unwrap(choice, taken ? [...taken.childNodes] : []);
  }
  return new XMLSerializer().serializeToString(doc);
}

/** The Word file with those parts plainer, or as it is if none needs it. */
export async function plainWord(bytes: Uint8Array): Promise<JSZip | Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  let changed = false;
  const paper = paperOf(await zip.file(/^word\/document\d*\.xml$/)[0]?.async('string') ?? '');
  for (const file of zip.file(TEXT_PART)) {
    const plain = plainPart(await file.async('string'), paper);
    if (plain === null) continue;
    zip.file(file.name, plain);
    changed = true;
  }
  return changed ? zip : bytes;
}
