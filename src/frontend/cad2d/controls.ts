// The 2D CAD viewer's controls, as design/cad-light.html, cad-dark.html and cad-layers.html show them:
// the readout (top left), the toolbar with Fit, Dark / light sheet and Layers (top right), and the
// Layers drawer. Also the drawing-side work they do: recolouring for the sheet and hiding layers.
import * as THREE from 'three';

export type Sheet = 'light' | 'dark';

/** Each sheet's background, and the colour colour 7 (black/white) strokes and text take on it. */
export const SHEETS: Readonly<Record<Sheet, { background: number; neutral: number }>> = {
  light: { background: 0xffffff, neutral: 0x000000 },
  dark: { background: 0x202c30, neutral: 0xffffff },
};

/** userData a label from entities.ts carries, for recolouring it with the sheet. */
interface CadTextData {
  isCadText: true;
  colorHex: string;
  recolorText: (hex: string) => void;
}

/** What a drawable remembers of the colour it was loaded with. */
interface BaseColor {
  baseColor?: number;
}

type Drawable = THREE.Mesh | THREE.Line | THREE.Points;

const isDrawable = (node: THREE.Object3D): node is Drawable =>
  node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points;

const cadText = (node: THREE.Object3D): CadTextData | null =>
  (node.userData as Partial<CadTextData>).isCadText ? (node.userData as CadTextData) : null;

const hexOf = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/**
 * Whether a colour is colour 7's white (or a black or white close to it), which
 * flips with the sheet so it stays visible on either. Judged on every channel, so
 * a pure blue (colour 5), dark as it looks, keeps its colour.
 */
export function isNearBlackOrWhite(hex: number): boolean {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  return Math.max(...channels) < 0x20 || Math.min(...channels) > 0xe0;
}

function materialsOf(node: Drawable): THREE.Material[] {
  const material = node.material;
  return Array.isArray(material) ? material : [material];
}

/** Recolours colour 7 strokes and text for `sheet`; every other colour stays as loaded. */
export function applySheet(root: THREE.Object3D, sheet: Sheet): void {
  const neutral = SHEETS[sheet].neutral;
  root.traverse((node) => {
    if (!isDrawable(node)) return;
    const data = node.userData as BaseColor;
    const text = cadText(node);
    if (text) {
      data.baseColor ??= new THREE.Color(text.colorHex).getHex();
      const want = isNearBlackOrWhite(data.baseColor) ? hexOf(neutral) : hexOf(data.baseColor);
      if (want !== text.colorHex) text.recolorText(want);
      return;
    }
    for (const material of materialsOf(node)) {
      if (!('color' in material) || !(material.color instanceof THREE.Color)) continue;
      data.baseColor ??= material.color.getHex();
      material.color.setHex(isNearBlackOrWhite(data.baseColor) ? neutral : data.baseColor);
    }
  });
}

/**
 * Every drawable under `root`, by the CAD layer it's on, in natural layer-name order.
 * An entity inside a block keeps its own layer, as AutoCAD hides it with that layer.
 */
export function collectLayers(root: THREE.Object3D): Map<string, THREE.Object3D[]> {
  const layers = new Map<string, THREE.Object3D[]>();
  root.traverse((node) => {
    if (!isDrawable(node)) return;
    const name = (node.userData as { layer?: string }).layer || '0';
    const nodes = layers.get(name) ?? [];
    nodes.push(node);
    layers.set(name, nodes);
  });
  const names = [...layers.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  return new Map(names.map((name) => [name, layers.get(name) ?? []]));
}

/**
 * Moves the visibility of layers that are off or frozen in the file from their layer
 * group (entities.ts hides the group) onto their drawables, so each layer's checkbox
 * alone decides what shows. A layer used only inside blocks has no group, so the
 * hidden ones come from `root.userData.hiddenLayers`. Returns which layers start shown.
 */
export function layerVisibility(root: THREE.Object3D, layers: ReadonlyMap<string, THREE.Object3D[]>): Map<string, boolean> {
  const hidden = new Set((root.userData as { hiddenLayers?: readonly string[] }).hiddenLayers ?? []);
  const shown = new Map<string, boolean>();
  for (const name of layers.keys()) {
    const group = root.children.find((child) => child.name === name);
    shown.set(name, !hidden.has(name) && (group?.visible ?? true));
  }
  for (const group of root.children) group.visible = true;
  for (const [name, nodes] of layers) setVisible(nodes, shown.get(name) ?? true);
  return shown;
}

function setVisible(nodes: readonly THREE.Object3D[], visible: boolean): void {
  for (const node of nodes) node.visible = visible;
}

/** What the controls ask the viewer to do. */
export interface ControlActions {
  fit(): void;
  /** Called after a layer is shown or hidden. */
  redraw(): void;
  /** Called after the sheet changed. */
  sheetChanged(sheet: Sheet): void;
  /** Called after the drawer opened or closed. */
  drawerToggled(open: boolean): void;
}

export interface CadControls {
  /** The readout, the toolbar and the drawer, for the viewer to put in its host. */
  readonly elements: readonly HTMLElement[];
  readonly sheet: Sheet;
  setReadout(x: string, y: string, zoom: string): void;
  toggleSheet(): void;
  toggleLayers(): void;
}

/** Builds the readout, toolbar and Layers drawer for a drawing's `layers`, each shown as `shown` says. */
export function createControls(doc: Document, layers: ReadonlyMap<string, THREE.Object3D[]>, shown: ReadonlyMap<string, boolean>, actions: ControlActions): CadControls {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] =>
    Object.assign(doc.createElement(tag), props);
  const button = (text: string, title: string, onClick: () => void): HTMLButtonElement => {
    const b = el('button', { type: 'button', textContent: text, title });
    b.addEventListener('click', onClick);
    return b;
  };

  const readout = el('output', { className: 'glass cad-readout' });
  readout.setAttribute('aria-label', 'Pointer in drawing units and fitted zoom');
  const [readX, readY, readZoom] = [el('span'), el('span'), el('span')];
  readout.append(readX, readY, readZoom);

  let sheet: Sheet = 'light';
  const tools = el('div', { className: 'cad-tools' });
  const toolbar = el('div', { className: 'glass hud cad-toolbar' });
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Drawing tools');
  const fitButton = button('Fit', 'Fit (F)', () => { actions.fit(); });
  const sheetButton = button('Dark / light sheet', 'Dark / light sheet (B)', () => { toggleSheet(); });
  sheetButton.setAttribute('aria-pressed', 'false');
  const layersButton = button('Layers', 'Layers (L)', () => { toggleLayers(); });
  layersButton.setAttribute('aria-expanded', 'false');
  layersButton.setAttribute('aria-controls', 'cad-layers');
  toolbar.append(fitButton, sheetButton, layersButton);

  const drawer = el('section', { className: 'glass cad-layers', id: 'cad-layers', hidden: true });
  drawer.setAttribute('aria-labelledby', 'cad-layers-title');
  const title = el('h2', { id: 'cad-layers-title', textContent: 'Layers' });
  const quick = el('div');
  quick.setAttribute('role', 'group');
  quick.setAttribute('aria-label', 'Layer visibility');
  const boxes: { box: HTMLInputElement; nodes: readonly THREE.Object3D[] }[] = [];
  const setAll = (visible: boolean): void => {
    for (const { box, nodes } of boxes) {
      box.checked = visible;
      setVisible(nodes, visible);
    }
    actions.redraw();
  };
  quick.append(button('All', 'Show every layer', () => { setAll(true); }), button('None', 'Hide every layer', () => { setAll(false); }));
  drawer.append(title, quick);
  for (const [name, nodes] of layers) {
    const box = el('input', { type: 'checkbox', checked: shown.get(name) ?? true });
    box.addEventListener('change', () => {
      setVisible(nodes, box.checked);
      actions.redraw();
    });
    const label = el('label');
    label.append(box, name);
    drawer.append(label);
    boxes.push({ box, nodes });
  }
  tools.append(toolbar, drawer);

  function toggleSheet(): void {
    sheet = sheet === 'light' ? 'dark' : 'light';
    sheetButton.setAttribute('aria-pressed', String(sheet === 'dark'));
    actions.sheetChanged(sheet);
  }

  function toggleLayers(): void {
    drawer.hidden = !drawer.hidden;
    layersButton.setAttribute('aria-expanded', String(!drawer.hidden));
    actions.drawerToggled(!drawer.hidden);
  }

  return {
    elements: [readout, tools],
    get sheet() { return sheet; },
    setReadout(x, y, zoom) {
      readX.textContent = `X ${x}`;
      readY.textContent = `Y ${y}`;
      readZoom.textContent = zoom;
    },
    toggleSheet,
    toggleLayers,
  };
}
