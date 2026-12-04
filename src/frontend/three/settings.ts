/**
 * The 3D view's choices (spec/requirements/models-3d, View controls): wireframe, brightness,
 * background and grid. They're held in memory for the session, so the next 3D file opens
 * with them, and never saved: Prysmix starts with the defaults every time.
 */

/**
 * Each background, by name, with its colour. `canvas` is the app's own (styles.css --canvas), and the default.
 * `grey` is the design's --model-grey (design/viewer.css).
 */
export const BACKGROUNDS = {
  canvas: '#f0f3f4',
  white: '#ffffff',
  grey: '#777777',
  black: '#000000',
} as const;
export type Background = keyof typeof BACKGROUNDS;

/** The order B steps through, coming back round to the default. */
const BACKGROUND_CYCLE: readonly Background[] = ['canvas', 'white', 'grey', 'black'];

/** The background B steps to from `background`. */
export function nextBackground(background: Background): Background {
  return BACKGROUND_CYCLE[(BACKGROUND_CYCLE.indexOf(background) + 1) % BACKGROUND_CYCLE.length] ?? 'canvas';
}

/** The brightness slider's range: a multiplier on the studio lights. */
const MIN_BRIGHTNESS = 0;
const MAX_BRIGHTNESS = 2;

/** What the settings are applied to: the shared 3D view. */
export interface SettingsTarget {
  setWireframe(on: boolean): void;
  /** `scale` multiplies the studio lights' strength. */
  setBrightness(scale: number): void;
  /** `colour` is a CSS hex colour. */
  setBackground(colour: string): void;
  setGrid(on: boolean): void;
}

export class ViewSettings {
  wireframe = false;
  brightness = 1;
  background: Background = 'canvas';
  grid = false;
  private readonly targets = new Set<SettingsTarget>();

  /** Applies every setting to `target`, and each later change as it's made, until the function it returns is called. */
  attach(target: SettingsTarget): () => void {
    this.apply(target);
    this.targets.add(target);
    return () => { this.targets.delete(target); };
  }

  /** Applies every setting to `target` once. */
  apply(target: SettingsTarget): void {
    target.setWireframe(this.wireframe);
    target.setBrightness(this.brightness);
    target.setBackground(BACKGROUNDS[this.background]);
    target.setGrid(this.grid);
  }

  toggleWireframe(): void {
    this.wireframe = !this.wireframe;
    for (const target of this.targets) target.setWireframe(this.wireframe);
  }

  /** Sets the brightness, kept within 0 to 2. */
  setBrightness(scale: number): void {
    this.brightness = Number.isFinite(scale) ? Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, scale)) : 1;
    for (const target of this.targets) target.setBrightness(this.brightness);
  }

  /** Steps to the next background: canvas, white, grey, black, and back to canvas. */
  cycleBackground(): void {
    this.background = nextBackground(this.background);
    for (const target of this.targets) target.setBackground(BACKGROUNDS[this.background]);
  }

  toggleGrid(): void {
    this.grid = !this.grid;
    for (const target of this.targets) target.setGrid(this.grid);
  }
}

/** The session's settings, which every 3D view takes up. */
export const sessionViewSettings = new ViewSettings();
