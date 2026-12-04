import { isSupportedFile } from '../shared/formats.js';

let launchQueue = [];
let appInstance = null;

function dirname(p) {
  const normalized = p.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx <= 0 ? '/' : p.slice(0, idx);
}

function joinPath(dir, name) {
  const sep = dir.includes('\\') ? '\\' : '/';
  return dir.endsWith('/') || dir.endsWith('\\') ? `${dir}${name}` : `${dir}${sep}${name}`;
}

export const api = {
  readFileBytes: async ({ path }) => {
    const bytes = await tjs.readFile(path);
    return Array.from(bytes);
  },

  listSiblingFiles: async ({ path }) => {
    const dir = dirname(path);
    const entries = [];
    for await (const item of await tjs.readDir(dir)) {
      if (item.isFile && isSupportedFile(item.name)) {
        entries.push(joinPath(dir, item.name));
      }
    }
    entries.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    return entries;
  },

  consumeLaunchFiles: () => {
    const files = [...launchQueue];
    launchQueue = [];
    return files;
  }
};

export function init(app) {
  appInstance = app;
}

export function onOpenFiles(paths, app) {
  const valid = paths.filter(isSupportedFile);
  if (!valid.length) return;
  if (appInstance) {
    appInstance.push('open-files', valid);
  } else {
    launchQueue.push(...valid);
  }
}
