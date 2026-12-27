import { getExtension } from '../../shared/formats';
import { baseName } from '../../shared/paths';
import { readTextFile } from '../documents/read-text';
import { parseTable, type Table, TableTooLarge } from '../documents/table';
import { createGrid, type Grid } from './grid';
import { COPY_HINT, type Viewer, ViewerError, type ViewerFactory } from './types';

/**
 * The table viewer (spec/requirements/documents, "Tables"), as design/csv.html shows it: the file
 * as a table on a white sheet (grid.ts), the first row as a header that stays in view.
 */
export const createTableViewer: ViewerFactory = (host) => {
  let grid: Grid | null = null;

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
      grid = createGrid(host.ownerDocument, table, { label: baseName(file.path).replace(/\.[^.]*$/, '') });
      host.classList.add('table-view');
      host.append(grid.region);
      grid.start();
    },

    dispose() {
      grid?.dispose();
      grid = null;
      host.classList.remove('table-view');
    },

    // The text is selected and copied, so there is no picture to snip.
    snapshot: () => Promise.resolve(null),
  };
  return viewer;
};
