import './table.css';
import { getExtension } from '../../shared/formats';
import { baseName } from '../../shared/paths';
import { readTextFile } from '../documents/read-text';
import { parseTable, type Table, TableTooLarge } from '../documents/table';
import { COPY_HINT, type Viewer, ViewerError, type ViewerFactory } from './types';

/** A row's height in CSS pixels: every row is this tall, so a row's place is its number times this. */
const ROW_HEIGHT = 46;
/** Rows drawn beyond each edge of the view, so a scroll shows rows already there. */
const OVERSCAN = 10;
/** A column is as wide as its longest cell among the first rows, within these many characters. */
const SAMPLE_ROWS = 500;
const MIN_CH = 6;
const MAX_CH = 40;
/** A cell or header longer than this may be cut short by its column, so it carries its whole text as a tooltip. */
const TIP_FROM = 20;

/** The column widths in characters, from the header and the first rows. */
function columnWidths(table: Table): number[] {
  const widths = Array.from({ length: table.columns }, (_, c) => Math.min(MAX_CH, Math.max(MIN_CH, table.header[c]?.length ?? 0)));
  for (const row of table.rows.slice(0, SAMPLE_ROWS)) {
    for (let c = 0; c < row.length; c++) widths[c] = Math.min(MAX_CH, Math.max(widths[c] ?? MIN_CH, row[c]?.length ?? 0));
  }
  return widths;
}

/**
 * The table viewer (spec/requirements/documents, "Tables"), as design/csv.html shows it: the file
 * as a table on a white sheet, the first row as a header that stays in view. Only the rows near the
 * view are in the DOM, with a spacer row each side standing in for the rest, so a file of 100,000
 * rows scrolls as smoothly as one of ten. The sheet is a focusable, scrolling region, so PageUp and
 * PageDown scroll it and Ctrl+C copies what is selected.
 */
export const createTableViewer: ViewerFactory = (host) => {
  const doc = host.ownerDocument;
  let region: HTMLElement | null = null;
  let resizeWatch: ResizeObserver | null = null;
  let frame = 0;

  const viewer: Viewer = {
    noSnip: COPY_HINT,

    async load(file, signal) {
      const text = await readTextFile(file.path, signal);
      let table: Table;
      try {
        table = parseTable(text, getExtension(file.path) === 'tsv' ? 'tsv' : 'csv');
      } catch (err) {
        // Too many columns or cells to draw: the "too large" card, not a page the WebView chokes on.
        throw err instanceof TableTooLarge ? new ViewerError('too-large') : err;
      }
      const columns = Math.max(table.columns, 1);

      const headerRow = doc.createElement('tr');
      headerRow.setAttribute('aria-rowindex', '1');
      for (let c = 0; c < table.columns; c++) {
        const th = doc.createElement('th');
        th.scope = 'col';
        const label = table.header[c] ?? '';
        th.textContent = label;
        if (label.length > TIP_FROM) th.title = label;
        headerRow.append(th);
      }
      const head = doc.createElement('thead');
      head.append(headerRow);

      /** A row, one tall cell, standing in for the rows above or below the ones drawn. */
      const makeSpacer = (): HTMLTableRowElement => {
        const tr = doc.createElement('tr');
        tr.className = 'spacer';
        tr.setAttribute('aria-hidden', 'true');
        const td = doc.createElement('td');
        td.colSpan = columns;
        tr.append(td);
        return tr;
      };
      const above = makeSpacer();
      const below = makeSpacer();
      const body = doc.createElement('tbody');
      body.append(above, below);

      const widths = columnWidths(table);
      const grid = doc.createElement('table');
      grid.setAttribute('aria-label', baseName(file.path).replace(/\.[^.]*$/, ''));
      grid.setAttribute('aria-rowcount', String(table.rows.length + 1));
      grid.style.minWidth = `calc(${String(widths.reduce((sum, w) => sum + w, 0))}ch + ${String(columns)} * var(--measure-24px))`;
      const cols = doc.createElement('colgroup');
      for (const width of widths) {
        const col = doc.createElement('col');
        col.style.width = `calc(${String(width)}ch + var(--measure-24px))`;
        cols.append(col);
      }
      grid.append(cols, head, body);

      const shown: HTMLTableRowElement[] = [];
      let first = 0;

      const buildRow = (index: number): HTMLTableRowElement => {
        const tr = doc.createElement('tr');
        tr.setAttribute('aria-rowindex', String(index + 2));
        const cells = table.rows[index] ?? [];
        for (let c = 0; c < table.columns; c++) {
          const td = doc.createElement('td');
          const text = cells[c] ?? '';
          td.textContent = text;
          if (text.length > TIP_FROM) td.title = text;
          tr.append(td);
        }
        return tr;
      };

      /**
       * Draws rows `from` to `to` (exclusive). Rows already drawn stay, and so does what the user has
       * selected in them: only the rows that left the window go, and the new ones are added at its ends.
       */
      const draw = (from: number, to: number): void => {
        const drawnTo = first + shown.length;
        if (from >= drawnTo || to <= first) {
          for (const tr of shown) tr.remove();
          shown.length = 0;
          first = from;
        }
        while (first < from) { shown.shift()?.remove(); first++; }
        while (first + shown.length > to) shown.pop()?.remove();
        while (first > from) { first--; const tr = buildRow(first); (shown[0] ?? below).before(tr); shown.unshift(tr); }
        for (let i = first + shown.length; i < to; i++) { const tr = buildRow(i); below.before(tr); shown.push(tr); }
        above.style.height = `${String(from * ROW_HEIGHT)}px`;
        below.style.height = `${String((table.rows.length - to) * ROW_HEIGHT)}px`;
      };

      const update = (): void => {
        frame = 0;
        if (!region) return;
        const top = Math.floor(region.scrollTop / ROW_HEIGHT);
        const bottom = Math.ceil((region.scrollTop + region.clientHeight) / ROW_HEIGHT);
        const from = Math.min(table.rows.length, Math.max(0, top - OVERSCAN));
        draw(from, Math.min(table.rows.length, Math.max(from, bottom + OVERSCAN)));
      };
      const schedule = (): void => { frame ||= requestAnimationFrame(update); };

      region = doc.createElement('section');
      region.className = 'document';
      region.tabIndex = 0;
      region.setAttribute('aria-label', 'Table');
      region.style.setProperty('--table-row', `${String(ROW_HEIGHT)}px`);
      region.append(grid);
      host.classList.add('table-view');
      host.append(region);
      update();
      region.addEventListener('scroll', schedule, { passive: true });
      resizeWatch = new ResizeObserver(schedule);
      resizeWatch.observe(region);

      // Focus puts the keys that scroll and copy to work at once, without a focus ring the user
      // didn't ask for: it shows once they Tab away and back.
      const shownRegion = region;
      shownRegion.dataset.quiet = '';
      shownRegion.addEventListener('blur', () => { delete shownRegion.dataset.quiet; }, { once: true });
      shownRegion.focus({ preventScroll: true });
    },

    dispose() {
      cancelAnimationFrame(frame);
      frame = 0;
      resizeWatch?.disconnect();
      resizeWatch = null;
      region?.remove();
      region = null;
      host.classList.remove('table-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
  return viewer;
};
