import { MatrixN } from '../math/MatrixN.js';
import { RotorN } from '../math/RotorN.js';
import { VectorN } from '../math/VectorN.js';
import {
  assertSameDimension,
  assertValidDimension,
  generateId,
  generateUUID
} from '../math/MathUtils.js';
import { EventDispatcher } from './EventDispatcher.js';

/**
 * Base scene-graph node in R^N (generalizing THREE.Object3D).
 * Every node carries an N-D position, N-D RotorN orientation, N-D scale,
 * and (N+1)x(N+1) homogeneous local & world transformation matrices.
 */
export class ObjectND extends EventDispatcher {
  readonly id: number = generateId();
  readonly uuid: string = generateUUID();
  readonly dim: number;

  name = '';
  type = 'ObjectND';
  visible = true;

  parent: ObjectND | null = null;
  readonly children: ObjectND[] = [];

  readonly position: VectorN;
  readonly rotation: RotorN;
  readonly scale: VectorN;

  readonly matrix: MatrixN;
  readonly matrixWorld: MatrixN;
  matrixAutoUpdate = true;
  matrixWorldNeedsUpdate = false;

  readonly isObjectND = true;

  constructor(dim: number) {
    super();
    assertValidDimension(dim);
    this.dim = dim;
    this.position = VectorN.zero(dim);
    this.rotation = RotorN.identity(dim);
    this.scale = VectorN.ones(dim);
    this.matrix = MatrixN.homogeneous(dim);
    this.matrixWorld = MatrixN.homogeneous(dim);
  }

  add(...objects: ObjectND[]): this {
    for (const obj of objects) {
      if (obj === this) {
        throw new Error('ObjectND.add: object cannot be added as a child of itself');
      }
      assertSameDimension(this.dim, obj.dim, 'ObjectND.add');
      if (obj.parent !== null) {
        obj.parent.remove(obj);
      }
      obj.parent = this;
      this.children.push(obj);
      obj.dispatchEvent({ type: 'added' });
    }
    return this;
  }

  remove(...objects: ObjectND[]): this {
    for (const obj of objects) {
      const idx = this.children.indexOf(obj);
      if (idx !== -1) {
        obj.parent = null;
        this.children.splice(idx, 1);
        obj.dispatchEvent({ type: 'removed' });
      }
    }
    return this;
  }

  clear(): this {
    for (const child of [...this.children]) {
      this.remove(child);
    }
    return this;
  }

  traverse(callback: (object: ObjectND) => void): void {
    callback(this);
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].traverse(callback);
    }
  }

  traverseVisible(callback: (object: ObjectND) => void): void {
    if (!this.visible) return;
    callback(this);
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].traverseVisible(callback);
    }
  }

  /**
   * Rotates this object in its local coordinate plane (i, j) by `angle` radians.
   */
  rotateOnPlane(i: number, j: number, angle: number): this {
    this.rotation.rotatePlane(i, j, angle);
    return this;
  }

  /**
   * Rotates this object in the parent/world coordinate plane (i, j) by `angle` radians.
   */
  rotateOnWorldPlane(i: number, j: number, angle: number): this {
    const step = RotorN.fromPlaneAngle(this.dim, i, j, angle);
    this.rotation.premultiply(step);
    return this;
  }

  /**
   * Translates along a local unit direction by `distance`.
   */
  translateOnAxis(axis: VectorN, distance: number): this {
    const worldDir = this.rotation.rotateVector(axis);
    this.position.addScaledVector(worldDir, distance);
    return this;
  }

  /**
   * Orients this object so its -e_{N-1} axis (for cameras) or +e_{N-1} axis points toward `target`.
   * Follows THREE.Object3D.lookAt conventions.
   */
  lookAt(target: VectorN, upVectors?: readonly VectorN[]): this {
    assertSameDimension(this.dim, target.dim, 'ObjectND.lookAt');
    const m = new MatrixN(this.dim);
    // Cameras look down -e_{N-1}; standard objects look down +e_{N-1}
    if ((this as { isCameraND?: boolean }).isCameraND) {
      m.lookAt(this.position, target, upVectors);
    } else {
      m.lookAt(target, this.position, upVectors);
    }
    this.rotation.setFromMatrix(m);
    return this;
  }

  updateMatrix(): void {
    this.matrix.compose(this.position, this.rotation, this.scale);
    this.matrixWorldNeedsUpdate = true;
  }

  updateMatrixWorld(force = false): void {
    if (this.matrixAutoUpdate) this.updateMatrix();

    if (this.matrixWorldNeedsUpdate || force) {
      if (this.parent === null) {
        this.matrixWorld.copy(this.matrix);
      } else {
        this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }

    for (let i = 0; i < this.children.length; i++) {
      this.children[i].updateMatrixWorld(force);
    }
  }

  getWorldPosition(target?: VectorN): VectorN {
    this.updateMatrixWorld(true);
    const out = target ?? new VectorN(this.dim);
    const lastCol = this.dim * this.matrixWorld.size;
    for (let i = 0; i < this.dim; i++) {
      out.components[i] = this.matrixWorld.elements[lastCol + i];
    }
    return out;
  }
}
