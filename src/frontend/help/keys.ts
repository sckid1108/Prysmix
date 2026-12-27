/**
 * The one table of Prysmix's keys and mouse controls (spec/requirements/opening-files,
 * Keyboard). The Keys popup is drawn from it, the shell's key handler dispatches
 * through it, and a unit test holds the viewers' own handlers to it.
 */

export const KEY_GROUPS = ['Browsing', 'Images', 'Audio and video', 'Drawings', '3D', 'Documents', 'Snip'] as const;
export type KeyGroup = (typeof KEY_GROUPS)[number];

/** What a row does, for the shell's handler. */
export type KeyAction =
  | 'open' | 'step' | 'keys' | 'close'
  | 'fit' | 'actual-size' | 'play' | 'refit' | 'sheet' | 'layers'
  | 'orbit' | 'pan' | 'zoom' | 'snip' | 'cancel-snip'
  | 'wireframe' | 'grid' | 'background' | 'reset-view'
  | 'page' | 'first-page' | 'last-page' | 'copy';

export interface KeyRow {
  group: KeyGroup;
  /** The ways to do it, each as its parts, which the popup joins with " + " and separates with " / ". */
  press: readonly (readonly string[])[];
  /** A few plain words. */
  does: string;
  /** The KeyboardEvent.key values that do it; a single character matches either case. Empty for the mouse. */
  keys: readonly string[];
  /** Held with Ctrl. */
  ctrl?: boolean;
  action: KeyAction;
  /**
   * The files under src/frontend that handle these keys themselves, when the shell
   * doesn't. Left out, the shell dispatches the row through shellAction.
   */
  handlers?: readonly string[];
}

/** Parts of `press` that are mouse gestures, drawn as words rather than key caps. */
export const MOUSE_WORDS: ReadonlySet<string> = new Set(['Left-drag', 'Right-drag', 'drag', 'Wheel']);

/** The viewers that show a file a page (or a book's section, or a slide) at a time. */
const PAGED = ['viewers/pdf.ts', 'viewers/comic.ts', 'viewers/book.ts', 'viewers/slides.ts'] as const;

export const KEY_ROWS: readonly KeyRow[] = [
  { group: 'Browsing', press: [['Ctrl', 'O']], does: 'Open a file', keys: ['o'], ctrl: true, action: 'open' },
  { group: 'Browsing', press: [['←'], ['→']], does: 'Previous / next file', keys: ['ArrowLeft', 'ArrowRight'], action: 'step' },
  { group: 'Browsing', press: [['F1']], does: 'Show Keys', keys: ['F1'], action: 'keys' },
  { group: 'Browsing', press: [['Esc']], does: 'Close a popup', keys: ['Escape'], action: 'close' },
  { group: 'Images', press: [['F']], does: 'Fit to window', keys: ['f'], action: 'fit' },
  { group: 'Images', press: [['1']], does: 'Actual size', keys: ['1'], action: 'actual-size' },
  { group: 'Audio and video', press: [['Space']], does: 'Play / pause', keys: [' '], action: 'play', handlers: ['viewers/media.ts'] },
  { group: 'Drawings', press: [['F'], ['R']], does: 'Fit drawing', keys: ['f', 'r'], action: 'refit', handlers: ['viewers/cad2d.ts'] },
  { group: 'Drawings', press: [['B']], does: 'Switch sheet colour', keys: ['b'], action: 'sheet', handlers: ['viewers/cad2d.ts'] },
  { group: 'Drawings', press: [['L']], does: 'Show / hide layers', keys: ['l'], action: 'layers', handlers: ['viewers/cad2d.ts'] },
  { group: '3D', press: [['F']], does: 'Fit model', keys: ['f'], action: 'fit' },
  { group: '3D', press: [['W']], does: 'Textures / wireframe', keys: ['w'], action: 'wireframe', handlers: ['viewers/model3d.ts'] },
  { group: '3D', press: [['G']], does: 'Grid on / off', keys: ['g'], action: 'grid', handlers: ['viewers/model3d.ts'] },
  { group: '3D', press: [['B']], does: 'Background colour', keys: ['b'], action: 'background', handlers: ['viewers/model3d.ts'] },
  { group: '3D', press: [['Home']], does: 'Reset view', keys: ['Home'], action: 'reset-view', handlers: ['viewers/model3d.ts'] },
  { group: '3D', press: [['Left-drag']], does: 'Orbit', keys: [], action: 'orbit' },
  { group: '3D', press: [['Right-drag'], ['Shift', 'drag']], does: 'Pan', keys: [], action: 'pan' },
  { group: '3D', press: [['Wheel']], does: 'Zoom toward pointer', keys: [], action: 'zoom' },
  { group: 'Documents', press: [['F']], does: 'Fit page width', keys: ['f'], action: 'fit' },
  // In a PDF, a comic, an e-book or a presentation these go from page to page; the text and table views leave PageUp and PageDown to scroll natively.
  { group: 'Documents', press: [['PageUp'], ['PageDown']], does: 'Page up / down', keys: ['PageUp', 'PageDown'], action: 'page', handlers: PAGED },
  { group: 'Documents', press: [['Home']], does: 'First page', keys: ['Home'], action: 'first-page', handlers: PAGED },
  { group: 'Documents', press: [['End']], does: 'Last page', keys: ['End'], action: 'last-page', handlers: PAGED },
  { group: 'Documents', press: [['Ctrl', 'Wheel']], does: 'Zoom', keys: [], action: 'zoom' },
  { group: 'Documents', press: [['Ctrl', 'C']], does: 'Copy selected text', keys: [], action: 'copy' },
  { group: 'Snip', press: [['S']], does: 'Start a snip', keys: ['s'], action: 'snip' },
  { group: 'Snip', press: [['Esc']], does: 'Cancel a snip', keys: ['Escape'], action: 'cancel-snip', handlers: ['snip.ts'] },
];

/** The accelerator letter for the File menu's Open…, which the native menu handles with Ctrl. */
export const OPEN_MENU_KEY = KEY_ROWS.find((row) => row.action === 'open')?.keys[0];

function matchesKey(key: string, pressed: string): boolean {
  return key.length === 1 ? key === pressed.toLowerCase() : key === pressed;
}

/**
 * The shell's action for a key press, or null when it isn't the shell's: a row a
 * viewer or Snip handles itself, the menu's Ctrl+O, or any other key.
 */
export function shellAction(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>): KeyAction | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  const row = KEY_ROWS.find((r) => !r.handlers && !r.ctrl && r.keys.some((k) => matchesKey(k, e.key)));
  return row?.action ?? null;
}
