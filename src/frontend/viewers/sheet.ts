import './sheet.css';
import { getExtension } from '../../shared/formats';
import { type OfficeFile, readOfficeFile } from '../office/file';
import type { FromWorkbook, SheetTable, ToWorkbook } from '../office/workbook';
import { createGrid, type Grid } from './grid';
import { COPY_HINT, type Viewer, ViewerError } from './types';

/** How tall a sheet's rows are: closer than a table's, as a spreadsheet's are, and a million of them still fit. */
const ROW_HEIGHT = 28;
/** A worker that says nothing for this long is taken to be stuck. */
export const SILENCE_LIMIT_MS = 120_000;
const EMPTY_NOTE = 'This sheet is empty.';
const CUT_NOTE = 'This sheet is larger than Prysmix shows: its first rows and columns are here.';
const FAILED_NOTE = "That sheet couldn't be read. Select it to try again.";
const HIDDEN_NOTE = 'Every sheet in this workbook is hidden.';

/** Where a workbook is read. Unit tests pass their own. */
export interface SheetDeps {
  read: typeof readOfficeFile;
  makeWorker(): Worker;
}
const DEFAULT_DEPS: SheetDeps = {
  read: readOfficeFile,
  makeWorker: () => new Worker(new URL('../office/workbook.worker.ts', import.meta.url), { type: 'module' }),
};

/** An `.xls` from before 1993: no container, but the workbook's records alone, the first of which says so. */
const isOldXls = (bytes: Uint8Array): boolean => bytes[0] === 0x09 && (bytes[1] ?? 9) <= 8;
/** Text, as far as its start shows, with something in it. */
const isText = (bytes: Uint8Array): boolean => {
  const start = bytes.subarray(0, 4096);
  return !start.includes(0) && start.some((byte) => byte > 0x20);
};

/**
 * Whether the file is a workbook, which SheetJS wouldn't say: it reads any bytes at all as a table. What some programs
 * write as an `.xls` is a web page or plain text, so that is taken, but only under that name.
 */
function isWorkbook({ bytes, container, kind }: OfficeFile, path: string): boolean {
  if (container === 'zip') return kind === 'excel' || kind === 'odf-spreadsheet';
  if (container === 'compound') return true;
  return getExtension(path) === 'xls' && (isOldXls(bytes) || isText(bytes));
}

/** A workbook open in a worker of its own. Each thing asked of it has its own answer, or its own failure. */
class Reader {
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve: (answer: FromWorkbook) => void; reject: (reason: ViewerError) => void; silence: ReturnType<typeof setTimeout> }>();
  private stopped = false;

  constructor(private readonly worker: Worker, private readonly onLost: () => void = () => undefined) {
    worker.addEventListener('error', () => { this.lose(); });
    worker.addEventListener('message', ({ data }: MessageEvent<FromWorkbook>) => {
      const asked = this.waiting.get(data.id);
      if (!asked) return;
      this.waiting.delete(data.id);
      clearTimeout(asked.silence);
      if (data.kind === 'failed') asked.reject(new ViewerError(data.reason));
      else asked.resolve(data);
    });
  }

  private ask(message: { kind: 'open'; bytes: Uint8Array } | { kind: 'sheet'; index: number }, transfer: Transferable[] = []): Promise<FromWorkbook> {
    return new Promise((resolve, reject) => {
      if (this.stopped) { reject(new ViewerError('damaged')); return; }
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject, silence: setTimeout(() => { this.lose(); }, SILENCE_LIMIT_MS) });
      this.worker.postMessage({ ...message, id } satisfies ToWorkbook, transfer);
    });
  }

  async open(bytes: Uint8Array): Promise<{ names: string[]; active: number }> {
    const answer = await this.ask({ kind: 'open', bytes }, [bytes.buffer]);
    if (answer.kind !== 'opened') throw new ViewerError('damaged');
    return answer;
  }

  async sheet(index: number): Promise<SheetTable> {
    const answer = await this.ask({ kind: 'sheet', index });
    if (answer.kind !== 'sheet') throw new ViewerError('damaged');
    return answer.table;
  }

  /** The worker broke or is stuck: it will answer nothing more. */
  private lose(): void {
    if (this.stopped) return;
    this.onLost();
    this.stop();
  }

  /** Ends the worker. Whatever is still waiting for it fails. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.worker.terminate();
    for (const { reject, silence } of this.waiting.values()) {
      clearTimeout(silence);
      reject(new ViewerError('damaged'));
    }
    this.waiting.clear();
  }
}

interface Opened { reader: Reader; names: string[]; active: number }

/**
 * The spreadsheet viewer (spec/requirements/documents, "Spreadsheets"): a workbook's sheets as tabs, over the one
 * shown as a table with its columns' letters and rows' numbers. A worker of its own reads it, and is kept while the
 * file is open for the sheets still to be looked at.
 */
export function createSheetViewer(host: HTMLElement, deps: SheetDeps = DEFAULT_DEPS): Viewer {
  const doc = host.ownerDocument;
  const tabs = doc.createElement('div');
  tabs.className = 'sheet-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Sheets');
  const note = doc.createElement('p');
  note.className = 'sheet-note';
  note.setAttribute('role', 'status');
  let grid: Grid | null = null;
  /** The workbook in its worker, for as long as that is there: it is read again if the worker is lost. */
  let opened: Promise<Opened> | null = null;
  /** Ends when the file is closed, with whatever is being read of it. */
  let life = new AbortController();
  let path = '';
  /** What the note says of the sheet shown. */
  let usual = '';
  /** The sheet that is shown, whose tab is the selected one, and the one on its way, if any. */
  let current = -1;
  let coming: number | null = null;

  function mark(): void {
    [...tabs.children].forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === current));
      if (i === coming) tab.setAttribute('aria-busy', 'true');
      else tab.removeAttribute('aria-busy');
      (tab as HTMLElement).tabIndex = i === Math.max(0, current) ? 0 : -1;
    });
  }

  function say(text: string): void {
    note.textContent = text;
    if (text) host.append(note);
    else note.remove();
  }

  function show(index: number, table: SheetTable): void {
    const { header, rows, columns, numbers, cut } = table;
    current = index;
    mark();
    // Not in the tests' DOM.
    (tabs.children[index] as Partial<HTMLElement> | undefined)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    grid?.dispose();
    grid = createGrid(doc, { header, rows, columns }, {
      label: tabs.children[index]?.textContent ?? '',
      rowHeads: true,
      rowHeight: ROW_HEIGHT,
      isNumber: (row, column) => numbers[row * columns + column] === 1,
    });
    host.append(grid.region);
    // A workbook opens at the sheet it was saved at, which may hold nothing, or only a chart.
    usual = cut ? CUT_NOTE : rows.length === 0 ? EMPTY_NOTE : '';
    say(usual);
    grid.start();
  }

  /**
   * Shows another sheet once it has been read. Until then, and if it can't be, the one shown stays, and so does the
   * mark on its tab: the values in view are always those of the sheet named as selected.
   */
  async function goTo(index: number): Promise<void> {
    if (index === coming) return;
    // Back to the one shown, before the other came.
    coming = index === current ? null : index;
    mark();
    say(usual);
    if (coming === null) return;
    const { signal } = life;
    const wanted = (): boolean => coming === index && !signal.aborted;
    try {
      const { reader, names } = await workbook();
      // Its worker was lost, and the file is another by now: its places are not those of the tabs.
      if (names.join('\n') !== [...tabs.children].map(({ textContent }) => textContent).join('\n')) throw new ViewerError('damaged');
      const table = await reader.sheet(index);
      if (!wanted()) return;
      coming = null;
      show(index, table);
    } catch {
      if (!wanted()) return;
      coming = null;
      mark();
      say(FAILED_NOTE);
    }
  }

  /** The workbook, opened in a worker if it isn't: the first time, and after its worker broke or was stuck. */
  function workbook(): Promise<Opened> {
    if (opened) return opened;
    const forget = (): void => { if (opened === opening) opened = null; };
    const opening = openWorkbook(path, life.signal, forget);
    opened = opening;
    opening.catch(forget);
    return opening;
  }

  async function openWorkbook(file: string, signal: AbortSignal, onLost: () => void): Promise<Opened> {
    const office = await deps.read(file, signal);
    if (!isWorkbook(office, file)) throw new ViewerError('damaged');
    signal.throwIfAborted();
    const reader = new Reader(deps.makeWorker(), onLost);
    signal.addEventListener('abort', () => { reader.stop(); }, { once: true });
    try {
      return { reader, ...await reader.open(office.bytes) };
    } catch (err) {
      reader.stop();
      throw err;
    }
  }

  function fillTabs(names: readonly string[]): void {
    tabs.replaceChildren(...names.map((name, i) => {
      const tab = doc.createElement('button');
      tab.type = 'button';
      tab.textContent = name;
      tab.title = name;
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', () => { void goTo(i); });
      return tab;
    }));
  }

  return {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const own = new AbortController();
      life = own;
      const onAbort = (): void => { own.abort(signal.reason); };
      signal.addEventListener('abort', onAbort, { once: true });
      path = file.path;
      try {
        const { reader, names, active } = await workbook();
        const table = names.length > 0 ? await reader.sheet(active) : null;
        signal.throwIfAborted();
        host.classList.add('table-view', 'sheet-view');
        fillTabs(names);
        if (table) {
          host.append(tabs);
          show(active, table);
        } else say(HIDDEN_NOTE);
      } catch (err) {
        signal.throwIfAborted();
        throw err;
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
    },

    dispose() {
      life.abort(new Error('The file was closed.'));
      opened = null;
      coming = null;
      grid?.dispose();
      grid = null;
      tabs.remove();
      note.remove();
      host.classList.remove('table-view', 'sheet-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
}
