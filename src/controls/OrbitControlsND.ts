import { CameraND, OrthographicCameraND, PerspectiveCameraND } from '../cameras/CameraND.js';
import { EventDispatcher } from '../core/EventDispatcher.js';
import { ObjectND } from '../core/ObjectND.js';
import { clamp } from '../math/MathUtils.js';
import { RotorN } from '../math/RotorN.js';
import { VectorN } from '../math/VectorN.js';

export interface OrbitControlsNDOptions {
  /**
   * Optional target object to rotate directly in world planes (ideal for inspecting N-D polytopes).
   * When omitted, rotates the camera itself around `target`.
   */
  rotateTarget?: ObjectND;
  rotateSpeed?: number;
  zoomSpeed?: number;
  minDistance?: number;
  maxDistance?: number;
  /** Primary [horizontalPlane, verticalPlane] for normal drag. Defaults depend on dim. */
  primaryPlanes?: [[number, number], [number, number]];
  /** Secondary [horizontalPlane, verticalPlane] for Shift+drag / right-drag in dim >= 4. */
  secondaryPlanes?: [[number, number], [number, number]];
}

/**
 * Interactive N-dimensional orbit/trackball controller (generalizing THREE.OrbitControls).
 *
 * - Normal pointer drag rotates the primary coordinate planes (XY in 2D; XZ & YZ in 3D+).
 * - Shift + drag (or right-button drag) in 4D+ rotates higher-dimensional planes (XW & YW by default).
 * - Mouse wheel smoothly zooms camera distance or orthographic/2D zoom.
 */
export class OrbitControlsND extends EventDispatcher {
  readonly camera: CameraND;
  readonly domElement: HTMLElement;
  readonly target: VectorN;

  rotateTarget: ObjectND | null;
  rotateSpeed: number;
  zoomSpeed: number;
  minDistance: number;
  maxDistance: number;
  enabled = true;

  primaryPlanes: [[number, number], [number, number]];
  secondaryPlanes: [[number, number], [number, number]];

  private dragging = false;
  private secondaryMode = false;
  private lastX = 0;
  private lastY = 0;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(camera: CameraND, domElement: HTMLElement, options: OrbitControlsNDOptions = {}) {
    super();
    this.camera = camera;
    this.domElement = domElement;
    this.target = VectorN.zero(camera.dim);

    this.rotateTarget = options.rotateTarget ?? null;
    this.rotateSpeed = options.rotateSpeed ?? 0.007;
    this.zoomSpeed = options.zoomSpeed ?? 0.0012;
    this.minDistance = options.minDistance ?? 1.8;
    this.maxDistance = options.maxDistance ?? 20;

    const d = camera.dim;
    this.primaryPlanes =
      options.primaryPlanes ??
      (d === 2
        ? [
            [0, 1],
            [0, 1]
          ]
        : [
            [0, 2],
            [1, 2]
          ]);
    this.secondaryPlanes =
      options.secondaryPlanes ??
      (d >= 4
        ? [
            [0, 3],
            [1, 3]
          ]
        : this.primaryPlanes);

    this.onPointerDownBound = this.onPointerDown.bind(this);
    this.onPointerMoveBound = this.onPointerMove.bind(this);
    this.onPointerUpBound = this.onPointerUp.bind(this);
    this.onWheelBound = this.onWheel.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();

    domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    domElement.addEventListener('wheel', this.onWheelBound, { passive: false });
    domElement.addEventListener('contextmenu', this.onContextMenuBound);
  }

  private onPointerDown(e: PointerEvent): void {
    if (!this.enabled) return;
    this.dragging = true;
    this.secondaryMode = e.shiftKey || e.button === 2;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    try {
      this.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer id
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.enabled || !this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    const useSecondary = this.secondaryMode || e.shiftKey;
    const [hPlane, vPlane] = useSecondary ? this.secondaryPlanes : this.primaryPlanes;
    const angleH = dx * this.rotateSpeed;
    const angleV = dy * this.rotateSpeed;

    if (this.rotateTarget) {
      if (this.camera.dim === 2) {
        this.rotateTarget.rotateOnWorldPlane(0, 1, (dx - dy) * this.rotateSpeed);
      } else {
        if (Math.abs(angleH) > 1e-7) {
          this.rotateTarget.rotateOnWorldPlane(hPlane[0], hPlane[1], angleH);
        }
        if (Math.abs(angleV) > 1e-7) {
          this.rotateTarget.rotateOnWorldPlane(vPlane[0], vPlane[1], -angleV);
        }
      }
    } else {
      // Orbit camera position around target
      const offset = new VectorN(this.camera.dim).subVectors(this.camera.position, this.target);
      const rotor = RotorN.identity(this.camera.dim);
      if (this.camera.dim === 2) {
        rotor.rotatePlane(0, 1, -(dx - dy) * this.rotateSpeed);
      } else {
        if (Math.abs(angleH) > 1e-7) rotor.rotatePlane(hPlane[0], hPlane[1], -angleH);
        if (Math.abs(angleV) > 1e-7) rotor.rotatePlane(vPlane[0], vPlane[1], angleV);
      }
      rotor.rotateVector(offset, offset);
      this.camera.position.addVectors(this.target, offset);
      this.camera.lookAt(this.target);
    }

    this.dispatchEvent({ type: 'change' });
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    try {
      this.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  }

  private onWheel(e: WheelEvent): void {
    if (!this.enabled) return;
    e.preventDefault();
    const factor = Math.exp(e.deltaY * this.zoomSpeed);

    if (this.camera.dim === 2 || (this.camera as OrthographicCameraND).isOrthographicCameraND) {
      const cam = this.camera as PerspectiveCameraND | OrthographicCameraND;
      cam.zoom = clamp(cam.zoom / factor, 0.25, 8);
    } else {
      const offset = new VectorN(this.camera.dim).subVectors(this.camera.position, this.target);
      const dist = clamp(offset.length() * factor, this.minDistance, this.maxDistance);
      if (offset.lengthSq() > 1e-10) {
        offset.setLength(dist);
        this.camera.position.addVectors(this.target, offset);
        this.camera.focusDistance = dist;
      }
    }

    this.dispatchEvent({ type: 'change' });
  }

  dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.domElement.removeEventListener('wheel', this.onWheelBound);
    this.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
  }
}
