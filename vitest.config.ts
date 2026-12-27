import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/viewers/**/*.test.ts'],
    environment: 'node',
    // A few load whole libraries or unpack large files, which takes over the usual 5 s on a busy machine.
    testTimeout: 30_000,
    restoreMocks: true,
    unstubGlobals: true,
    // pdfjs-dist 6.5.438's worker leaves this rejection unhandled when a document read in pieces is
    // destroyed while it loads (pdf.worker.mjs, setupDoc's ensureNotTerminated): its own, and harmless.
    // Every other unhandled error still fails the run.
    onUnhandledError: (error) => !(error.message === 'Worker was terminated' && /pdf\.worker\.mjs/.test(error.stack ?? '')),
  },
});
