// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeFile } from '../../src/frontend/office/file';
import type { FromWorkbook, SheetTable, ToWorkbook } from '../../src/frontend/office/workbook';
import { createSheetViewer, SILENCE_LIMIT_MS } from '../../src/frontend/viewers/sheet';
import type { Viewer } from '../../src/frontend/viewers/types';

/** A worker that the test answers for. */
class FakeWorker extends EventTarget {
  readonly asked: ToWorkbook[] = [];
  ended = false;
  postMessage(message: ToWorkbook): void { this.asked.push(message); }
  terminate(): void { this.ended = true; }
  answer(message: FromWorkbook): void { this.dispatchEvent(new MessageEvent('message', { data: message })); }
  /** Answers the newest request for the sheet at `index`, with one cell. */
  sheet(index: number, text: string): void {
    const id = this.asked.findLast((each) => each.kind === 'sheet' && each.index === index)?.id ?? -1;
    this.answer({ id, kind: 'sheet', table: tableOf(text) });
  }
  fail(index: number): void {
    const id = this.asked.findLast((each) => each.kind === 'sheet' && each.index === index)?.id ?? -1;
    this.answer({ id, kind: 'failed', reason: 'damaged' });
  }
}
const tableOf = (text: string): SheetTable => ({ header: ['', 'A'], rows: [['1', text]], columns: 2, numbers: new Uint8Array(2), cut: false });
const settle = (): Promise<void> => new Promise((resolve) => { queueMicrotask(() => { setImmediate(resolve); }); });

let workers: FakeWorker[];
let host: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById('host') as HTMLElement;
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn(); });
  workers = [];
});
afterEach(() => { vi.useRealTimers(); });

const viewerOf = (file: Partial<OfficeFile> = {}): Viewer => createSheetViewer(host, {
  read: () => Promise.resolve({ bytes: new Uint8Array([1]), container: 'zip', kind: 'excel', ...file }),
  makeWorker: () => { const worker = new FakeWorker(); workers.push(worker); return worker as unknown as Worker; },
});
/** Opens a workbook of these sheets at the first, which says its own name. */
async function open(names: string[] = ['Budget', 'Forecast', 'Notes']): Promise<Viewer> {
  const viewer = viewerOf();
  const loading = viewer.load({ path: 'C:\\a.xlsx', kind: 'spreadsheet' }, new AbortController().signal);
  await start(names);
  if (names.length > 0) workers.at(-1)?.sheet(0, names[0] ?? '');
  await loading;
  return viewer;
}
async function start(names: string[]): Promise<void> {
  await settle();
  const worker = workers.at(-1);
  worker?.answer({ id: worker.asked[0]?.id ?? 0, kind: 'opened', names, active: 0 });
  await settle();
}
const tab = (name: string): HTMLElement => [...host.querySelectorAll<HTMLElement>('[role=tab]')].find(({ textContent }) => textContent === name) as HTMLElement;
/** The selected tab, the cell in view, and the note. */
const seen = (): (string | null | undefined)[] => [host.querySelector('[aria-selected=true]')?.textContent, host.querySelector('td:not([colspan])')?.textContent, host.querySelector('.sheet-note')?.textContent];

describe('the spreadsheet viewer', () => {
  it('keeps the sheet shown the selected one until another has come', async () => {
    await open();
    tab('Forecast').click();
    await settle();
    expect(seen()).toEqual(['Budget', 'Budget', undefined]);
    expect(tab('Forecast').getAttribute('aria-busy')).toBe('true');
    workers[0]?.sheet(1, 'Forecast');
    await settle();
    expect(seen()).toEqual(['Forecast', 'Forecast', undefined]);
    expect(host.querySelector('[aria-busy]')).toBeNull();
  });

  it('says that a sheet could not be read, over the one still shown, and tries again when asked', async () => {
    await open();
    tab('Forecast').click();
    await settle();
    workers[0]?.fail(1);
    await settle();
    expect(seen()).toEqual(['Budget', 'Budget', expect.stringContaining("couldn't be read")]);
    tab('Forecast').click();
    await settle();
    expect(workers[0]?.asked.filter((each) => each.kind === 'sheet' && each.index === 1)).toHaveLength(2);
    workers[0]?.sheet(1, 'Forecast');
    await settle();
    expect(seen()).toEqual(['Forecast', 'Forecast', undefined]);
  });

  it('takes the answers of the sheet wanted last, whatever comes late or fails', async () => {
    await open();
    tab('Forecast').click();
    await settle();
    tab('Notes').click();
    await settle();
    workers[0]?.sheet(2, 'Notes');
    await settle();
    workers[0]?.fail(1);
    await settle();
    expect(seen()).toEqual(['Notes', 'Notes', undefined]);
    // Asked for, then left for the one shown.
    tab('Budget').click();
    tab('Notes').click();
    await settle();
    workers[0]?.sheet(0, 'Budget');
    await settle();
    expect(seen()).toEqual(['Notes', 'Notes', undefined]);
  });

  it('reads the workbook again in another worker when the first broke, and only once', async () => {
    await open();
    workers[0]?.dispatchEvent(new Event('error'));
    expect(workers[0]?.ended).toBe(true);
    tab('Forecast').click();
    tab('Notes').click();
    await start(['Budget', 'Forecast', 'Notes']);
    expect(workers).toHaveLength(2);
    workers[1]?.sheet(2, 'Notes');
    await settle();
    expect(seen()).toEqual(['Notes', 'Notes', undefined]);
  });

  it('shows no sheet under the name of another if the file has changed since', async () => {
    await open();
    workers[0]?.dispatchEvent(new Event('error'));
    tab('Forecast').click();
    await start(['Budget', 'New', 'Forecast']);
    expect(seen()).toEqual(['Budget', 'Budget', expect.stringContaining("couldn't be read")]);
  });

  it('gives up on a worker that says nothing', async () => {
    await open();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    tab('Forecast').click();
    await settle();
    vi.advanceTimersByTime(SILENCE_LIMIT_MS);
    await settle();
    expect(seen()).toEqual(['Budget', 'Budget', expect.stringContaining("couldn't be read")]);
    expect(workers[0]?.ended).toBe(true);
  });

  it('says so when every sheet is hidden, and shows none', async () => {
    await open([]);
    expect(seen()).toEqual([undefined, undefined, 'Every sheet in this workbook is hidden.']);
  });

  it('ends its worker when the file is closed, or overtaken as it opens', async () => {
    (await open()).dispose();
    expect(workers[0]?.ended).toBe(true);
    const overtaken = new AbortController();
    const loading = viewerOf().load({ path: 'C:\\b.xlsx', kind: 'spreadsheet' }, overtaken.signal);
    await settle();
    overtaken.abort(new Error('overtaken'));
    await expect(loading).rejects.toThrow('overtaken');
    expect(workers[1]?.ended).toBe(true);
  });

  it('takes text and web pages for a workbook only as an .xls, and nothing else that is none', async () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    const cases: [string, Partial<OfficeFile>, boolean][] = [
      ['a.xls', { bytes: bytes('<table><tr><td>1'), container: 'other', kind: null }, true],
      ['a.xls', { bytes: Uint8Array.of(9, 8, 6, 0, 0, 5), container: 'other', kind: null }, true],
      ['a.xlsx', { bytes: bytes('1,2'), container: 'other', kind: null }, false],
      ['a.ods', { bytes: bytes('1,2'), container: 'other', kind: null }, false],
      ['a.xls', { bytes: new Uint8Array(0), container: 'other', kind: null }, false],
      ['a.xls', { bytes: bytes(' \r\n'), container: 'other', kind: null }, false],
      ['a.xls', { bytes: Uint8Array.of(1, 0, 2), container: 'other', kind: null }, false],
      ['a.xlsx', { kind: 'word' }, false], ['a.xlsx', { kind: null }, false], ['a.xlsx', { kind: 'odf-spreadsheet' }, true],
    ];
    for (const [name, file, taken] of cases) {
      workers = [];
      const loading = viewerOf(file).load({ path: `C:\\${name}`, kind: 'spreadsheet' }, new AbortController().signal);
      loading.catch(() => undefined);
      await settle();
      expect(workers.length, `${name} ${String(file.kind)}`).toBe(taken ? 1 : 0);
      if (!taken) await expect(loading).rejects.toMatchObject({ reason: 'damaged' });
    }
  });
});
