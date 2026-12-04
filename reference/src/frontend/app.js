import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { USDZLoader } from 'three/examples/jsm/loaders/USDZLoader.js';
import { ImageMagick, initializeImageMagick } from '@imagemagick/magick-wasm';
import magickWasmUrl from '@imagemagick/magick-wasm/magick.wasm?url';
import occtimportjs from 'occt-import-js';
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import { ALL_EXTENSIONS, classifyFile, getExtension, isSupportedFile } from '../shared/formats.js';

const DONATE_URL = 'https://buymeacoffee.com/tenuvahdesigns';
const MAX_RECENT = 10;

const state = {
  currentPath: null,
  siblings: [],
  siblingIndex: -1,
  recentFiles: [],
  magickReady: false,
  occtInstance: null,
  // 2D pan/zoom state
  imgBitmap: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  dragging2D: false,
  lastMouseX: 0,
  lastMouseY: 0,
  // 3D state
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  animFrameId: null
};

// DOM refs
const views = {
  splash: document.getElementById('splash-screen'),
  v2d: document.getElementById('view-2d'),
  v3d: document.getElementById('view-3d'),
  media: document.getElementById('view-media')
};
const canvas2D = document.getElementById('canvas-2d');
const ctx2D = canvas2D.getContext('2d');
const container3D = document.getElementById('container-3d');
const playerVideo = document.getElementById('player-video');
const playerAudioWrap = document.getElementById('player-audio-wrap');
const playerAudio = document.getElementById('player-audio');
const audioTitle = document.getElementById('audio-title');
const statusPill = document.getElementById('status-pill');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnSnip = document.getElementById('btn-snip');
const btnEdit = document.getElementById('btn-edit');
const btnDonate = document.getElementById('btn-donate');
const snipOverlay = document.getElementById('snip-overlay');
const snipBox = document.getElementById('snip-box');
const aboutModal = document.getElementById('about-modal');

function setStatus(msg) {
  if (!msg) {
    statusPill.classList.add('hidden');
  } else {
    statusPill.textContent = msg;
    statusPill.classList.remove('hidden');
  }
}

function showView(name) {
  Object.entries(views).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
}

function fileUrl(path) {
  const normalized = path.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${encodeURI(normalized)}` : `file:///${encodeURI(normalized)}`;
}

function baseName(path) {
  return path.replace(/\\/g, '/').split('/').pop() || path;
}

// --- Lazy WASM Initializers ---
async function ensureMagick() {
  if (state.magickReady) return;
  const resp = await fetch(magickWasmUrl);
  const wasmBytes = new Uint8Array(await resp.arrayBuffer());
  await initializeImageMagick(wasmBytes);
  state.magickReady = true;
}

async function ensureOcct() {
  if (state.occtInstance) return state.occtInstance;
  state.occtInstance = await occtimportjs({
    locateFile: () => occtWasmUrl
  });
  return state.occtInstance;
}

// --- Resource Cleanup ---
function disposeCurrentView() {
  // 2D cleanup
  if (state.imgBitmap) {
    state.imgBitmap.close?.();
    state.imgBitmap = null;
  }
  ctx2D.clearRect(0, 0, canvas2D.width, canvas2D.height);

  // Media cleanup
  playerVideo.pause();
  playerVideo.removeAttribute('src');
  playerVideo.load();
  playerAudio.pause();
  playerAudio.removeAttribute('src');
  playerAudio.load();

  // 3D cleanup
  if (state.animFrameId) {
    cancelAnimationFrame(state.animFrameId);
    state.animFrameId = null;
  }
  if (state.scene) {
    state.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          Object.values(m).forEach((val) => {
            if (val && typeof val.dispose === 'function') val.dispose();
          });
          m.dispose();
        });
      }
    });
    state.scene = null;
  }
  if (state.controls) {
    state.controls.dispose();
    state.controls = null;
  }
  if (state.renderer) {
    state.renderer.dispose();
    state.renderer.domElement.remove();
    state.renderer = null;
  }
}

// --- 2D Rendering ---
function render2D() {
  if (!state.imgBitmap) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas2D.getBoundingClientRect();
  canvas2D.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas2D.height = Math.max(1, Math.floor(rect.height * dpr));

  ctx2D.save();
  ctx2D.scale(dpr, dpr);
  ctx2D.clearRect(0, 0, rect.width, rect.height);

  const drawW = state.imgBitmap.width * state.zoom;
  const drawH = state.imgBitmap.height * state.zoom;
  const x = (rect.width - drawW) / 2 + state.panX;
  const y = (rect.height - drawH) / 2 + state.panY;

  ctx2D.imageSmoothingEnabled = state.zoom < 3;
  ctx2D.drawImage(state.imgBitmap, x, y, drawW, drawH);
  ctx2D.restore();
}

function fit2DToScreen() {
  if (!state.imgBitmap) return;
  const rect = canvas2D.getBoundingClientRect();
  const scaleX = (rect.width * 0.92) / state.imgBitmap.width;
  const scaleY = (rect.height * 0.92) / state.imgBitmap.height;
  state.zoom = Math.min(1, scaleX, scaleY);
  state.panX = 0;
  state.panY = 0;
  render2D();
}

async function load2DImage(path, useMagick) {
  showView('v2d');
  if (!useMagick) {
    const img = new Image();
    img.src = fileUrl(path);
    await img.decode();
    state.imgBitmap = await createImageBitmap(img);
    fit2DToScreen();
    return;
  }

  await ensureMagick();
  const byteArr = await tiny.api.call('readFileBytes', { path });
  const rawBytes = new Uint8Array(byteArr);

  const pngBytes = await new Promise((resolve) => {
    ImageMagick.read(rawBytes, (image) => {
      image.write('PNG', (data) => {
        resolve(new Uint8Array(data));
      });
    });
  });

  const blob = new Blob([pngBytes], { type: 'image/png' });
  state.imgBitmap = await createImageBitmap(blob);
  fit2DToScreen();
}

// --- 3D & CAD Rendering ---
function setupThreeScene() {
  const width = container3D.clientWidth || window.innerWidth;
  const height = container3D.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container3D.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1016);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 10000);
  camera.position.set(2.5, 2.0, 3.0);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(5, 10, 7);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.6);
  fillLight.position.set(-6, -4, -5);
  scene.add(fillLight);

  const grid = new THREE.GridHelper(10, 20, 0x263042, 0x18202c);
  scene.add(grid);

  state.renderer = renderer;
  state.scene = scene;
  state.camera = camera;
  state.controls = controls;

  const animate = () => {
    state.animFrameId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  };
  animate();
}

function frameObject3D(object) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;

  object.position.sub(center);
  object.position.y += size.y / 2;

  const dist = maxDim * 1.8;
  state.camera.position.set(dist * 0.8, dist * 0.65, dist);
  state.camera.near = maxDim / 1000;
  state.camera.far = maxDim * 100;
  state.camera.updateProjectionMatrix();
  state.controls.target.set(0, size.y * 0.4, 0);
  state.controls.update();
}

async function load3DModel(path, isCad) {
  showView('v3d');
  setupThreeScene();

  if (isCad) {
    const occt = await ensureOcct();
    const byteArr = await tiny.api.call('readFileBytes', { path });
    const fileBuffer = new Uint8Array(byteArr);
    const ext = getExtension(path);

    let result;
    if (ext === 'iges' || ext === 'igs') {
      result = occt.ReadIgesFile(fileBuffer, null);
    } else if (ext === 'brep') {
      result = occt.ReadBrepFile(fileBuffer, null);
    } else {
      result = occt.ReadStepFile(fileBuffer, null);
    }

    const group = new THREE.Group();
    for (const meshData of result.meshes) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(meshData.attributes.position.array, 3));
      if (meshData.attributes.normal) {
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.attributes.normal.array, 3));
      }
      if (meshData.index) {
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(meshData.index.array), 1));
      }
      if (!meshData.attributes.normal) {
        geometry.computeVertexNormals();
      }
      const color = meshData.color ? new THREE.Color(...meshData.color) : new THREE.Color(0x94a3b8);
      const material = new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.45 });
      group.add(new THREE.Mesh(geometry, material));
    }
    state.scene.add(group);
    frameObject3D(group);
    return;
  }

  const ext = getExtension(path);
  const url = fileUrl(path);
  let loadedObject = null;

  if (ext === 'glb' || ext === 'gltf') {
    const gltf = await new GLTFLoader().loadAsync(url);
    loadedObject = gltf.scene;
  } else if (ext === 'obj') {
    loadedObject = await new OBJLoader().loadAsync(url);
  } else if (ext === 'fbx') {
    loadedObject = await new FBXLoader().loadAsync(url);
  } else if (ext === 'stl') {
    const geom = await new STLLoader().loadAsync(url);
    geom.computeVertexNormals();
    loadedObject = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4 }));
  } else if (ext === 'ply') {
    const geom = await new PLYLoader().loadAsync(url);
    geom.computeVertexNormals();
    loadedObject = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0x94a3b8, vertexColors: Boolean(geom.attributes.color) }));
  } else if (ext === 'dae') {
    const dae = await new ColladaLoader().loadAsync(url);
    loadedObject = dae.scene;
  } else if (ext === 'usdz') {
    loadedObject = await new USDZLoader().loadAsync(url);
  } else if (ext === '3ds') {
    loadedObject = await new ThreeMFLoader().loadAsync(url);
  }

  if (loadedObject) {
    state.scene.add(loadedObject);
    frameObject3D(loadedObject);
  }
}

// --- HTML5 Media Playback ---
function loadMedia(path, kind) {
  showView('media');
  const url = fileUrl(path);
  if (kind === 'video') {
    playerAudioWrap.classList.add('hidden');
    playerVideo.classList.remove('hidden');
    playerVideo.src = url;
    playerVideo.play().catch(() => {});
  } else {
    playerVideo.classList.add('hidden');
    playerAudioWrap.classList.remove('hidden');
    audioTitle.textContent = baseName(path);
    playerAudio.src = url;
    playerAudio.play().catch(() => {});
  }
}

// --- File Opening & Recent History ---
async function recordRecent(path) {
  const filtered = state.recentFiles.filter((p) => p !== path);
  state.recentFiles = [path, ...filtered].slice(0, MAX_RECENT);
  await tiny.store.set('recentFiles', state.recentFiles);
  rebuildMenus();
}

async function openFile(path, refreshSiblings = true) {
  const kind = classifyFile(path);
  if (!kind) {
    setStatus(`Unsupported format: ${baseName(path)}`);
    setTimeout(() => setStatus(null), 2500);
    return;
  }

  setStatus(`Opening ${baseName(path)}…`);
  disposeCurrentView();

  state.currentPath = path;
  btnEdit.disabled = false;
  tiny.win.setTitle(`Prysmix — ${baseName(path)}`);

  try {
    if (kind === 'native-image') {
      await load2DImage(path, false);
    } else if (kind === 'magick-image') {
      await load2DImage(path, true);
    } else if (kind === 'mesh-3d') {
      await load3DModel(path, false);
    } else if (kind === 'cad-3d') {
      await load3DModel(path, true);
    } else if (kind === 'video' || kind === 'audio') {
      loadMedia(path, kind);
    }

    await recordRecent(path);

    if (refreshSiblings) {
      state.siblings = await tiny.api.call('listSiblingFiles', { path });
    }
    state.siblingIndex = state.siblings.indexOf(path);
    const hasMultiple = state.siblings.length > 1;
    btnPrev.classList.toggle('hidden', !hasMultiple);
    btnNext.classList.toggle('hidden', !hasMultiple);
  } catch (err) {
    tiny.log('Error opening file:', err);
    setStatus(`Failed to load ${baseName(path)}`);
    setTimeout(() => setStatus(null), 3000);
    return;
  }

  setStatus(null);
}

function stepDirectory(delta) {
  if (state.siblings.length <= 1 || state.siblingIndex === -1) return;
  const nextIdx = (state.siblingIndex + delta + state.siblings.length) % state.siblings.length;
  openFile(state.siblings[nextIdx], false);
}

// --- 2D Snip Tool ---
function startSnip() {
  snipOverlay.classList.remove('hidden');
  snipBox.style.display = 'none';
}

function cancelSnip() {
  snipOverlay.classList.add('hidden');
  snipBox.style.display = 'none';
}

async function captureSnipRect(x, y, w, h) {
  if (w < 4 || h < 4) return;
  const dpr = window.devicePixelRatio || 1;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.round(w * dpr);
  outCanvas.height = Math.round(h * dpr);
  const outCtx = outCanvas.getContext('2d');
  outCtx.fillStyle = '#0d1016';
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  if (views.v2d.classList.contains('active')) {
    outCtx.drawImage(canvas2D, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, outCanvas.width, outCanvas.height);
  } else if (views.v3d.classList.contains('active') && state.renderer) {
    state.renderer.render(state.scene, state.camera);
    outCtx.drawImage(state.renderer.domElement, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, outCanvas.width, outCanvas.height);
  } else if (views.media.classList.contains('active') && !playerVideo.classList.contains('hidden')) {
    const vRect = playerVideo.getBoundingClientRect();
    const scaleX = playerVideo.videoWidth / (vRect.width || 1);
    const scaleY = playerVideo.videoHeight / (vRect.height || 1);
    outCtx.drawImage(
      playerVideo,
      (x - vRect.left) * scaleX,
      (y - vRect.top) * scaleY,
      w * scaleX,
      h * scaleY,
      0,
      0,
      outCanvas.width,
      outCanvas.height
    );
  }

  const dataUrl = outCanvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1];
  await tiny.clipboard.write({ image: base64 });
  setStatus('Snip copied to clipboard');
  setTimeout(() => setStatus(null), 1800);
}

// --- Native Menu Bar ---
function rebuildMenus() {
  const recentSubmenu = state.recentFiles.length
    ? [
        ...state.recentFiles.map((p, idx) => ({
          id: `recent:${idx}`,
          label: baseName(p)
        })),
        { separator: true },
        { id: 'recent-clear', label: 'Clear Recent' }
      ]
    : [{ id: 'recent-empty', label: 'No Recent Files', enabled: false }];

  const isMac = tiny.system.isMacOS();
  tiny.menu.set([
    ...(isMac
      ? [
          {
            role: 'app',
            items: [{ id: 'about', label: 'About Prysmix' }]
          }
        ]
      : []),
    {
      title: 'File',
      items: [
        { id: 'file-open', label: 'Open…', key: 'o' },
        { id: 'file-recent', label: 'Open Recent', submenu: recentSubmenu },
        { separator: true },
        { id: 'file-edit', label: 'Open in Default Editor', key: 'e', enabled: Boolean(state.currentPath) }
      ]
    },
    { role: 'edit' },
    {
      role: 'help',
      items: [
        ...(!isMac ? [{ id: 'about', label: 'About Prysmix' }] : []),
        { id: 'donate', label: 'Support Tenuvah Designs…' }
      ]
    }
  ]);
}

tiny.menu.on(async (id) => {
  if (id === 'file-open') {
    const picked = await tiny.dialog.openFile({ types: [...ALL_EXTENSIONS] });
    if (picked) openFile(picked);
  } else if (id.startsWith('recent:')) {
    const idx = Number(id.split(':')[1]);
    const target = state.recentFiles[idx];
    if (target) openFile(target);
  } else if (id === 'recent-clear') {
    state.recentFiles = [];
    await tiny.store.set('recentFiles', []);
    rebuildMenus();
  } else if (id === 'file-edit' && state.currentPath) {
    tiny.app.shell.open(state.currentPath);
  } else if (id === 'about') {
    aboutModal.classList.remove('hidden');
  } else if (id === 'donate') {
    tiny.app.shell.open(DONATE_URL);
  }
});

// --- Event Listeners ---
btnPrev.addEventListener('click', () => stepDirectory(-1));
btnNext.addEventListener('click', () => stepDirectory(1));
btnSnip.addEventListener('click', startSnip);
btnEdit.addEventListener('click', () => {
  if (state.currentPath) tiny.app.shell.open(state.currentPath);
});
btnDonate.addEventListener('click', () => tiny.app.shell.open(DONATE_URL));
document.getElementById('btn-about-donate').addEventListener('click', () => tiny.app.shell.open(DONATE_URL));
document.getElementById('btn-about-close').addEventListener('click', () => aboutModal.classList.add('hidden'));

// 2D Pan & Zoom
canvas2D.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  state.zoom = Math.min(20, Math.max(0.05, state.zoom * factor));
  render2D();
}, { passive: false });

canvas2D.addEventListener('mousedown', (e) => {
  state.dragging2D = true;
  state.lastMouseX = e.clientX;
  state.lastMouseY = e.clientY;
});

window.addEventListener('mousemove', (e) => {
  if (!state.dragging2D) return;
  state.panX += e.clientX - state.lastMouseX;
  state.panY += e.clientY - state.lastMouseY;
  state.lastMouseX = e.clientX;
  state.lastMouseY = e.clientY;
  render2D();
});

window.addEventListener('mouseup', () => {
  state.dragging2D = false;
});

// 2D Snip Mouse Drag
let snipStartX = 0;
let snipStartY = 0;
let snipDragging = false;

snipOverlay.addEventListener('mousedown', (e) => {
  snipDragging = true;
  snipStartX = e.clientX;
  snipStartY = e.clientY;
  snipBox.style.left = `${snipStartX}px`;
  snipBox.style.top = `${snipStartY}px`;
  snipBox.style.width = '0px';
  snipBox.style.height = '0px';
  snipBox.style.display = 'block';
});

snipOverlay.addEventListener('mousemove', (e) => {
  if (!snipDragging) return;
  const x = Math.min(snipStartX, e.clientX);
  const y = Math.min(snipStartY, e.clientY);
  const w = Math.abs(e.clientX - snipStartX);
  const h = Math.abs(e.clientY - snipStartY);
  snipBox.style.left = `${x}px`;
  snipBox.style.top = `${y}px`;
  snipBox.style.width = `${w}px`;
  snipBox.style.height = `${h}px`;
});

snipOverlay.addEventListener('mouseup', async (e) => {
  if (!snipDragging) return;
  snipDragging = false;
  const x = Math.min(snipStartX, e.clientX);
  const y = Math.min(snipStartY, e.clientY);
  const w = Math.abs(e.clientX - snipStartX);
  const h = Math.abs(e.clientY - snipStartY);
  cancelSnip();
  await captureSnipRect(x, y, w, h);
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!snipOverlay.classList.contains('hidden')) cancelSnip();
    if (!aboutModal.classList.contains('hidden')) aboutModal.classList.add('hidden');
  } else if (e.key === 'ArrowLeft') {
    stepDirectory(-1);
  } else if (e.key === 'ArrowRight') {
    stepDirectory(1);
  }
});

// Resize handling
window.addEventListener('resize', () => {
  if (views.v2d.classList.contains('active')) render2D();
  if (views.v3d.classList.contains('active') && state.renderer && state.camera) {
    const w = container3D.clientWidth;
    const h = container3D.clientHeight;
    state.camera.aspect = w / h;
    state.camera.updateProjectionMatrix();
    state.renderer.setSize(w, h);
  }
});

// Drag & Drop + OS Open Events
tiny.win.onDrop((paths) => {
  const valid = paths.find(isSupportedFile);
  if (valid) openFile(valid);
});

tiny.api.on('open-files', (paths) => {
  if (paths && paths.length) openFile(paths[0]);
});

// Boot
(async () => {
  const saved = await tiny.store.get('recentFiles');
  if (Array.isArray(saved)) state.recentFiles = saved.slice(0, MAX_RECENT);
  rebuildMenus();

  const initialFiles = await tiny.api.call('consumeLaunchFiles');
  if (initialFiles && initialFiles.length) {
    await openFile(initialFiles[0]);
  }
})();
