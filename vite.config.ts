import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromRoot = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// `vite build` builds the frontend into dist-frontend/, which `tinyjs build` puts in the app. Not into
// dist/, where the built app keeps its data: Vite empties the folder it builds into.
// `vite build --mode backend` bundles the txiki.js backend into dist-backend/main.js.
export default defineConfig(({ mode }) =>
  mode === 'backend'
    ? {
        publicDir: false,
        build: {
          outDir: fromRoot('./dist-backend'),
          emptyOutDir: true,
          target: 'es2022',
          minify: false,
          lib: {
            entry: fromRoot('./src/backend/main.ts'),
            formats: ['es'],
            fileName: () => 'main.js',
          },
        },
      }
    : {
        root: fromRoot('./src/frontend'),
        // tinyjs serves the built app at app://localhost/ (tinyjs.json "pageOrigin": "app"), so assets are found from its root.
        base: '/',
        publicDir: false,
        build: {
          outDir: fromRoot('./dist-frontend'),
          emptyOutDir: true,
          target: 'es2022',
          // pdf.js's character maps, fonts and decoders stay files beside the app (documents/pdfjs.ts),
          // rather than data: URLs inlined into its code.
          assetsInlineLimit: (file) => (file.includes('pdfjs-dist') ? false : undefined),
        },
        // The WASM engines load their .wasm files by URL. Pre-bundling them in the dev
        // server would move the JS away from those files and break the lookup.
        // occt-import-js is told its WASM's URL (three/cad3d.worker.ts), and is CommonJS,
        // which the CAD worker can only import once it's pre-bundled as an ES module. libarchive-wasm
        // (archives/unpack.worker.ts) is the same.
        optimizeDeps: {
          exclude: ['@imagemagick/magick-wasm', '@mlightcad/libredwg-web'],
          include: ['occt-import-js', 'libarchive-wasm'],
        },
        server: {
          port: 5173,
          strictPort: true,
        },
      }
);
