// cad2d-camera.js
// Top-down orthographic camera and OrbitControls preset for 2D CAD (.dxf / .dwg) files.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Frames a 2D CAD root group to fit cleanly inside an OrthographicCamera viewport
 * and records `camera.userData.baseFitZoom` so zoom readouts treat fit-to-screen as 100%.
 *
 * @param {THREE.OrthographicCamera} camera
 * @param {OrbitControls} controls
 * @param {THREE.Object3D} target
 * @param {number} [padding=1.08]
 * @returns {number} The computed fit zoom value
 */
export function frame2DCAD(camera, controls, target, padding = 1.08) {
  if (!camera || !target) return camera?.zoom ?? 1;

  target.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(target);

  if (box.isEmpty()) {
    camera.position.set(0, 0, 100);
    camera.zoom = 1;
    camera.userData.baseFitZoom = 1;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    }
    return 1;
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const frustumWidth = Math.max(camera.right - camera.left, 1e-6);
  const frustumHeight = Math.max(camera.top - camera.bottom, 1e-6);

  const objWidth = Math.max(size.x, 1e-4);
  const objHeight = Math.max(size.y, 1e-4);

  const zoomX = frustumWidth / (objWidth * padding);
  const zoomY = frustumHeight / (objHeight * padding);
  const fitZoom = Math.min(zoomX, zoomY);

  const zOffset = Math.max(size.z * 2, 100);
  camera.position.set(center.x, center.y, center.z + zOffset);
  camera.up.set(0, 1, 0);
  camera.zoom = fitZoom;
  camera.userData.baseFitZoom = fitZoom;
  camera.updateProjectionMatrix();

  if (controls) {
    controls.target.set(center.x, center.y, center.z);
    controls.update();
  }

  return fitZoom;
}

/**
 * Creates a locked top-down OrthographicCamera + OrbitControls preset for 2D CAD drawings.
 * Includes R / F keyboard shortcuts to snap back to center-fit and automatic resize handling.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {HTMLElement} container
 * @param {object} [options]
 * @param {number} [options.frustumSize=100]
 * @param {number} [options.padding=1.08]
 * @param {boolean} [options.enableShortcuts=true]
 */
export function create2DCADCamera(renderer, container, options = {}) {
  const frustumSize = options.frustumSize ?? 100;
  const defaultPadding = options.padding ?? 1.08;
  const enableShortcuts = options.enableShortcuts ?? true;

  const getSize = () => {
    const rect = container?.getBoundingClientRect?.();
    const width = Math.max(rect?.width || container?.clientWidth || window.innerWidth, 1);
    const height = Math.max(rect?.height || container?.clientHeight || window.innerHeight, 1);
    return { width, height, aspect: width / height };
  };

  const { aspect } = getSize();
  const halfH = frustumSize / 2;
  const halfW = halfH * aspect;

  const camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, -100000, 100000);
  camera.position.set(0, 0, 100);
  camera.up.set(0, 1, 0);
  camera.userData.baseFitZoom = 1;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableRotate = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.minZoom = 0.0001;
  controls.maxZoom = 100000;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.PAN,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.touches = {
    ONE: THREE.TOUCH.PAN,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };

  let cachedTarget = null;
  let cachedPadding = defaultPadding;

  const fit = (target = cachedTarget, padding = cachedPadding) => {
    if (target) {
      cachedTarget = target;
      cachedPadding = padding;
    }
    if (!cachedTarget) return camera.zoom;
    return frame2DCAD(camera, controls, cachedTarget, cachedPadding);
  };

  const resize = () => {
    const { aspect: nextAspect } = getSize();
    const h = frustumSize / 2;
    const w = h * nextAspect;
    camera.left = -w;
    camera.right = w;
    camera.top = h;
    camera.bottom = -h;
    camera.updateProjectionMatrix();
  };

  const onKeyDown = (e) => {
    if (!enableShortcuts) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

    const key = e.key?.toLowerCase();
    if (key === 'r' || key === 'f') {
      e.preventDefault();
      fit();
    }
  };

  if (enableShortcuts) {
    window.addEventListener('keydown', onKeyDown);
  }

  const dispose = () => {
    if (enableShortcuts) {
      window.removeEventListener('keydown', onKeyDown);
    }
    controls.dispose();
  };

  return {
    camera,
    controls,
    fit,
    resize,
    dispose,
  };
}
