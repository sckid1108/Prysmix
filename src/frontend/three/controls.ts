import * as THREE from 'three';

/** How far one window-height of drag turns the model: a full turn, as OrbitControls did. */
const TURN_PER_HEIGHT = 2 * Math.PI;
/** How much one wheel notch (100 pixels of deltaY) brings the camera in. */
const ZOOM_PER_NOTCH = 0.85;

interface ControlEvents {
  /** The camera moved. */
  change: object;
}

interface Drag {
  pointer: number;
  mode: 'rotate' | 'pan';
  x: number;
  y: number;
}

const _offset = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _move = new THREE.Vector3();
const _point = new THREE.Vector3();

/**
 * Mouse controls for the 3D view with no fixed "up": a left-drag turns the camera about
 * `target` around the screen's own axes, carrying the camera's up with it, so the model
 * can be turned over the top and underneath. Right-drag or Shift + drag pans, and the wheel
 * zooms toward the point under the pointer. Moves follow the pointer and stop when it does:
 * nothing drifts on after release.
 */
export class FreeControls extends THREE.EventDispatcher<ControlEvents> {
  /** The point the camera turns about and looks at. */
  readonly target = new THREE.Vector3();
  minDistance = 0;
  maxDistance = Infinity;
  private drag: Drag | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly element: HTMLElement) {
    super();
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    element.addEventListener('contextmenu', this.onContextMenu);
    element.style.touchAction = 'none';
  }

  /**
   * Turns the camera about the target as a drag of (`dx`, `dy`) pixels would: right turns the
   * model right, down tips its top toward the viewer, whichever way up the camera is.
   */
  rotate(dx: number, dy: number): void {
    const angle = (TURN_PER_HEIGHT * Math.hypot(dx, dy)) / Math.max(1, this.element.clientHeight);
    if (!angle) return;
    this.screenAxes();
    _axis.copy(_up).multiplyScalar(-dx).addScaledVector(_right, -dy).normalize();
    _turn.setFromAxisAngle(_axis, angle);
    _offset.subVectors(this.camera.position, this.target).applyQuaternion(_turn);
    this.camera.up.applyQuaternion(_turn).normalize();
    this.place(_offset);
  }

  /** Slides the camera and target across the screen, so the model follows a drag of (`dx`, `dy`) pixels. */
  pan(dx: number, dy: number): void {
    const perPixel = this.halfHeight() * 2 / Math.max(1, this.element.clientHeight);
    this.screenAxes();
    _move.copy(_right).multiplyScalar(-dx * perPixel).addScaledVector(_up, dy * perPixel);
    this.target.add(_move);
    this.camera.position.add(_move);
    this.changed();
  }

  /**
   * Brings the camera `scale` times as far from the target (under 1 is closer), toward the point
   * on the target's plane at `ndcX`, `ndcY` (-1 to 1 across the view), which stays where it is on screen.
   */
  zoom(scale: number, ndcX: number, ndcY: number): void {
    const distance = this.camera.position.distanceTo(this.target);
    const wanted = THREE.MathUtils.clamp(distance * scale, this.minDistance, this.maxDistance);
    if (!distance || wanted === distance) return;
    const halfHeight = this.halfHeight();
    this.screenAxes();
    _point.copy(this.target).addScaledVector(_right, ndcX * halfHeight * this.camera.aspect).addScaledVector(_up, ndcY * halfHeight);
    const ratio = wanted / distance;
    this.camera.position.sub(_point).multiplyScalar(ratio).add(_point);
    this.target.sub(_point).multiplyScalar(ratio).add(_point);
    this.changed();
  }

  /** Points the camera at the target again, after its position or up was set from outside. */
  update(): void {
    this.camera.lookAt(this.target);
  }

  dispose(): void {
    this.endDrag();
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('wheel', this.onWheel);
    this.element.removeEventListener('contextmenu', this.onContextMenu);
  }

  /** The screen's right and up, in the world, from where the camera looks. */
  private screenAxes(): void {
    _offset.subVectors(this.camera.position, this.target).normalize();
    _right.crossVectors(this.camera.up, _offset).normalize();
    _up.crossVectors(_offset, _right);
  }

  /** Half the view's height, in world units, at the target's distance. */
  private halfHeight(): number {
    return this.camera.position.distanceTo(this.target) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
  }

  private place(offset: THREE.Vector3): void {
    this.camera.position.copy(this.target).add(offset);
    this.changed();
  }

  private changed(): void {
    this.camera.lookAt(this.target);
    this.dispatchEvent({ type: 'change' });
  }

  private endDrag(): void {
    if (!this.drag) return;
    if (this.element.hasPointerCapture(this.drag.pointer)) this.element.releasePointerCapture(this.drag.pointer);
    this.drag = null;
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.drag) return;
    const pan = event.button === 2 || (event.button === 0 && event.shiftKey);
    if (!pan && event.button !== 0) return;
    this.drag = { pointer: event.pointerId, mode: pan ? 'pan' : 'rotate', x: event.clientX, y: event.clientY };
    this.element.setPointerCapture(event.pointerId);
    this.element.addEventListener('pointermove', this.onPointerMove);
    this.element.addEventListener('pointerup', this.onPointerUp);
    this.element.addEventListener('pointercancel', this.onPointerUp);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const { drag } = this;
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.mode === 'rotate') this.rotate(dx, dy);
    else this.pan(dx, dy);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.drag?.pointer === event.pointerId) this.endDrag();
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // Lines and pages, as some mice report, count as notches.
    const notches = event.deltaMode === 0 ? event.deltaY / 100 : Math.sign(event.deltaY);
    const box = this.element.getBoundingClientRect();
    const ndcX = ((event.clientX - box.left) / Math.max(1, box.width)) * 2 - 1;
    const ndcY = 1 - ((event.clientY - box.top) / Math.max(1, box.height)) * 2;
    this.zoom(ZOOM_PER_NOTCH ** -notches, ndcX, ndcY);
  };

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}
