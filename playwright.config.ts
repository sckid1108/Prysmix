import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { FIRST_RUN_VIEWPORT } from './tests/e2e/tiny-mock';

/** The range each checkout's UI-test port is picked from, clear of the dev server's 5173. */
const PORT_FIRST = 5200;
const PORT_COUNT = 800;

/**
 * The dev-server port for this checkout's UI tests. PRYSMIX_E2E_PORT sets it; otherwise it comes
 * from a hash of the checkout's folder, so two checkouts (the project's check and a worker's own
 * run) don't test each other's server. Windows paths are compared without case.
 */
function e2ePort(): number {
  const set = process.env.PRYSMIX_E2E_PORT;
  if (set !== undefined && set !== '') {
    const port = Number(set);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error(`PRYSMIX_E2E_PORT must be a port number, not "${set}"`);
    return port;
  }
  const folder = fileURLToPath(new URL('.', import.meta.url));
  const key = process.platform === 'win32' ? folder.toLowerCase() : folder;
  return PORT_FIRST + (createHash('sha256').update(key).digest().readUInt32BE(0) % PORT_COUNT);
}

const PORT = e2ePort();

/**
 * How many browsers the UI tests run at once. Playwright's default, half the processor's threads, was 16 on
 * the project's check machine: 16 browsers against the one dev server, the 3D ones drawing in software, left
 * pages "loading" until their tests timed out. PRYSMIX_E2E_WORKERS sets it.
 */
const WORKERS_DEFAULT = 6;
/**
 * At most this many of those run the 3D specs: each one draws on SwiftShader, which keeps several of the
 * processor's threads busy by itself.
 */
const WORKERS_3D = 2;

/** The UI tests' worker count: PRYSMIX_E2E_WORKERS if it's set, else WORKERS_DEFAULT. */
function e2eWorkers(): number {
  const set = process.env.PRYSMIX_E2E_WORKERS;
  if (set === undefined || set === '') return WORKERS_DEFAULT;
  const workers = Number(set);
  if (!Number.isInteger(workers) || workers < 1) throw new Error(`PRYSMIX_E2E_WORKERS must be a whole number of at least 1, not "${set}"`);
  return workers;
}

const WORKERS = e2eWorkers();
/** The specs that draw 3D models, splats and CAD parts. */
const MODEL_3D = /(model3d|splats|cad3d)\.spec\.ts$/;

// The frontend runs in WebView2 (Chromium) on Windows and WebKitGTK on Linux,
// so the UI tests run in the closest browser: Edge on Windows, WebKit elsewhere.
const browser =
  process.platform === 'win32'
    ? { ...devices['Desktop Edge'], channel: 'msedge' }
    : { ...devices['Desktop Safari'] };

export default defineConfig({
  testDir: './tests/e2e',
  // All Playwright output (traces, screenshots) stays in one ignored folder.
  outputDir: './playwright-report/results',
  fullyParallel: true,
  workers: WORKERS,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  // The device preset brings its own viewport, so the first-run page area comes after it.
  projects: [
    { name: 'webview', testIgnore: MODEL_3D, use: { ...browser, viewport: { ...FIRST_RUN_VIEWPORT } } },
    // 3D views draw on SwiftShader, the same software WebGL on every machine, so their
    // screenshots don't depend on the graphics card. They still differ a little between runs.
    {
      name: 'webview-3d',
      testMatch: MODEL_3D,
      workers: Math.min(WORKERS_3D, WORKERS),
      use: {
        ...browser,
        viewport: { ...FIRST_RUN_VIEWPORT },
        ...(process.platform === 'win32' ? { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : {}),
      },
      expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
    },
  ],
  // Playwright starts this checkout's own server and stops it after the run. It never reuses one
  // already on the port, which another checkout may have started: a taken port fails the run at once.
  webServer: {
    command: `npx vite --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
