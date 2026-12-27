import { fileSize, readFileBytes } from '../../shared/bridge';
import { CURRENT_RELEASE, type FileKind, getExtension, kindOfTsBytes, type Release, viewableKinds } from '../../shared/formats';
import { MAX_TEXT_BYTES } from '../../shared/text';
import { createComicViewer } from './comic';
import { createImageViewer } from './image';
import { createMediaViewer } from './media';
import { type ErrorCause, type Viewer, ViewerError, type ViewerFactory, type ViewerFile } from './types';

/** The image viewer, with the picture decoded by ImageMagick. */
export const createMagickViewer: ViewerFactory = (host) => createImageViewer(host, 'magick');

/**
 * A viewer that hands each file to the viewer `choose` picks for it (and may
 * retype it), once `choose` has settled, so it can fetch code or look in the file.
 * `choose` is told when the file is overtaken, to stop work it needn't finish.
 */
function delegatingViewer(
  choose: (file: ViewerFile, signal: AbortSignal) => Promise<{ factory: ViewerFactory; file: ViewerFile }>
): ViewerFactory {
  return (host) => {
    let viewer: Viewer | null = null;
    const outer: Viewer = {
      async load(file, signal, progress) {
        const chosen = await choose(file, signal);
        signal.throwIfAborted();
        viewer = chosen.factory(host);
        viewer.onEnded = () => { outer.onEnded?.(); };
        await viewer.load(chosen.file, signal, progress);
      },
      dispose: () => { viewer?.dispose(); },
      fit: () => { viewer?.fit?.(); },
      snapshot: (rect) => viewer?.snapshot(rect) ?? Promise.resolve(null),
      get noSnip() { return viewer?.noSnip; },
      get setRepeat() { return viewer?.setRepeat; },
    };
    return outer;
  };
}

/**
 * A viewer whose code `fetchFactory` fetches the first time it opens a file, so a
 * start-up that shows no such file never loads it.
 */
function lazyViewer(fetchFactory: () => Promise<ViewerFactory>): ViewerFactory {
  return delegatingViewer(async (file) => ({ factory: await fetchFactory(), file }));
}

/**
 * What a `.ts` file is, from its bytes. A file too large to be text is video, and so
 * is one that can't be read: the video viewer then reports why. The bridge has no
 * partial read, so a file up to the text limit is read whole, unless `signal` aborts
 * (the file was overtaken) first: then it isn't read at all.
 */
async function kindOfTsFile(path: string, signal: AbortSignal): Promise<'video' | 'code'> {
  try {
    const size = await fileSize(path);
    if (size > MAX_TEXT_BYTES || signal.aborted) return 'video';
    return kindOfTsBytes(await readFileBytes(path));
  } catch {
    return 'video';
  }
}

/**
 * The video viewer. A `.ts` file is looked inside first: a transport stream plays, and
 * text goes to the code viewer as TypeScript.
 */
export const createVideoViewer: ViewerFactory = delegatingViewer(async (file, signal) => {
  if (getExtension(file.path) === 'ts' && (await kindOfTsFile(file.path, signal)) === 'code') {
    return { factory: viewerFor('code'), file: { ...file, kind: 'code' } };
  }
  return { factory: createMediaViewer, file };
});

/** The 2D CAD viewer, with Three.js and LibreDWG fetched the first time a drawing opens. */
export const createLazyCad2dViewer = lazyViewer(async () => (await import('./cad2d')).createCad2dViewer);

/**
 * The 3D mesh viewer, with Three.js and its loaders fetched the first time a model
 * opens. A .ply that turns out to be a Gaussian splat goes to the splat viewer.
 */
export const createLazyMeshViewer = lazyViewer(async () => {
  const { createMeshViewer } = await import('./model3d');
  return (host) => createMeshViewer(host, viewerFor('splat-3d'));
});

/** The splat viewer, with Three.js and the splat library fetched the first time a splat opens. */
export const createLazySplatViewer = lazyViewer(async () => (await import('../three/splats')).createSplatViewer);

/** The 3D CAD viewer, with Three.js fetched the first time a part opens. OpenCascade starts on its worker then too. */
export const createLazyCad3dViewer = lazyViewer(async () => (await import('../three/cad3d')).createCad3dViewer);

/** The text, data and code viewer, with highlight.js fetched the first time such a file opens. */
export const createLazyTextViewer = lazyViewer(async () => (await import('./text')).createTextViewer);

/** The CSV and TSV table viewer, with Papa Parse fetched the first time a table opens. */
export const createLazyTableViewer = lazyViewer(async () => (await import('./table')).createTableViewer);

/** The PDF viewer, with pdf.js fetched the first time a PDF opens. */
export const createLazyPdfViewer = lazyViewer(async () => (await import('./pdf')).createPdfViewer);

/** The Markdown viewer, with marked and DOMPurify fetched the first time a Markdown file opens. */
export const createLazyMarkdownViewer = lazyViewer(async () => (await import('./markdown')).createMarkdownViewer);

/** The HTML safe preview, with its cleaner (DOMPurify) fetched the first time a page opens. */
export const createLazyHtmlViewer = lazyViewer(async () => (await import('./html')).createHtmlViewer);

/** The e-book viewer, with its readers and the cleaner (DOMPurify) fetched the first time a book opens. */
export const createLazyBookViewer = lazyViewer(async () => {
  const { createBookViewer } = await import('./book');
  return (host) => createBookViewer(host);
});

/** The viewer for word-processor files, with their readers fetched the first time one opens. */
export const createLazyOfficeViewer = lazyViewer(async () => {
  const { createOfficeViewer } = await import('./office');
  return (host) => createOfficeViewer(host);
});

/** The spreadsheet viewer. SheetJS is fetched by the worker that reads the file. */
export const createLazySheetViewer = lazyViewer(async () => {
  const { createSheetViewer } = await import('./sheet');
  return (host) => createSheetViewer(host);
});

/** The slide viewer, with its renderer and charts fetched the first time a presentation opens. */
export const createLazySlidesViewer = lazyViewer(async () => {
  const { createSlidesViewer } = await import('./slides');
  return (host) => createSlidesViewer(host);
});

/** The viewer for each kind this build can show. */
const VIEWERS: Readonly<Partial<Record<FileKind, ViewerFactory>>> = {
  'native-image': createImageViewer,
  'magick-image': createMagickViewer,
  video: createVideoViewer,
  audio: createMediaViewer,
  'cad-2d': createLazyCad2dViewer,
  'mesh-3d': createLazyMeshViewer,
  'splat-3d': createLazySplatViewer,
  'cad-3d': createLazyCad3dViewer,
  text: createLazyTextViewer,
  data: createLazyTextViewer,
  code: createLazyTextViewer,
  table: createLazyTableViewer,
  pdf: createLazyPdfViewer,
  markdown: createLazyMarkdownViewer,
  html: createLazyHtmlViewer,
  comic: (host) => createComicViewer(host),
  ebook: createLazyBookViewer,
  office: createLazyOfficeViewer,
  spreadsheet: createLazySheetViewer,
  slides: createLazySlidesViewer,
};

/** A viewer that only ever shows the error card for `reason`. */
function cardViewer(reason: ErrorCause): ViewerFactory {
  return () => ({
    load: () => Promise.reject(new ViewerError(reason)),
    dispose: () => undefined,
    snapshot: () => Promise.resolve(null),
  });
}

/**
 * The viewer for a kind. Kinds `release` can't show yet get the "coming soon"
 * card, and unknown types (null) the "not supported" one.
 */
export function viewerFor(kind: FileKind | null, release: Release = CURRENT_RELEASE): ViewerFactory {
  if (kind === null) return cardViewer('unsupported');
  const viewer = VIEWERS[kind];
  return viewableKinds(release).has(kind) && viewer ? viewer : cardViewer('coming-soon');
}
