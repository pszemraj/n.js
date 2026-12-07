import {
  EPSILON,
  assertSameDimension,
  assertValidDimension,
  clamp,
  lerp
} from './MathUtils.js';
import type { MatrixN } from './MatrixN.js';
import type { RotorN } from './RotorN.js';

/**
 * Arbitrary-dimensional vector in R^N, backed by Float64Array.
 * Generalizes THREE.Vector2 / THREE.Vector3 / THREE.Vector4 to any dimension N >= 1.
 */
export class VectorN {
  readonly dim: number;
  readonly components: Float64Array;

  constructor(dimOrValues: number | ArrayLike<number>) {
    if (typeof dimOrValues === 'number') {
      assertValidDimension(dimOrValues);
      this.dim = dimOrValues;
      this.components = new Float64Array(dimOrValues);
    } else {
      assertValidDimension(dimOrValues.length);
      this.dim = dimOrValues.length;
      this.components = Float64Array.from(dimOrValues);
    }
  }

  static zero(dim: number): VectorN {
    return new VectorN(dim);
  }

  static ones(dim: number): VectorN {
    return new VectorN(dim).setScalar(1);
  }

  static basis(dim: number, axis: number, value = 1): VectorN {
    assertValidDimension(dim);
    if (axis < 0 || axis >= dim) {
      throw new RangeError(`Basis axis ${axis} out of range for ${dim}D vector`);
    }
    const v = new VectorN(dim);
    v.components[axis] = value;
    return v;
  }

  static from(values: ArrayLike<number>): VectorN {
    return new VectorN(values);
  }

  static of(...values: number[]): VectorN {
    return new VectorN(values);
  }

  /**
   * Computes the generalized (N-1)-ary cross product in R^N via cofactor expansion
   * of the formal determinant [e_0..e_{N-1}; v_0; ...; v_{N-2}].
   * In 3D, generalizedCross([a, b]) === a x b.
   * The returned vector is orthogonal to every input vector and satisfies
   * det([v_0, ..., v_{N-2}, result]) >= 0 (specifically = ||result||^2).
   */
  static generalizedCross(vectors: readonly VectorN[]): VectorN {
    if (vectors.length === 0) {
      throw new Error('generalizedCross requires at least one vector (for N >= 2)');
    }
    const dim = vectors[0].dim;
    if (vectors.length !== dim - 1) {
      throw new Error(
        `generalizedCross in ${dim}D requires ${dim - 1} vectors, got ${vectors.length}`
      );
    }
    for (let i = 1; i < vectors.length; i++) {
      assertSameDimension(dim, vectors[i].dim, 'generalizedCross');
    }

    const result = new VectorN(dim);

    // Fast path for 2D (perpendicular vector)
    if (dim === 2) {
      result.components[0] = vectors[0].components[1];
      result.components[1] = -vectors[0].components[0];
      return result;
    }

    // Fast path for 3D (standard cross product)
    if (dim === 3) {
      const a = vectors[0].components;
      const b = vectors[1].components;
      result.components[0] = a[1] * b[2] - a[2] * b[1];
      result.components[1] = a[2] * b[0] - a[0] * b[2];
      result.components[2] = a[0] * b[1] - a[1] * b[0];
      return result;
    }

    // General N-D cofactor expansion along the last row (the result row),
    // ensuring det([v_0, ..., v_{N-2}, result]) = ||result||^2 >= 0.
    const m = dim - 1;
    const sub = new Float64Array(m * m);

    for (let k = 0; k < dim; k++) {
      for (let r = 0; r < m; r++) {
        const src = vectors[r].components;
        let col = 0;
        for (let c = 0; c < dim; c++) {
          if (c === k) continue;
          sub[r * m + col] = src[c];
          col++;
        }
      }
      const det = determinantRowMajor(sub, m);
      const sign = (m + k) % 2 === 0 ? 1 : -1;
      result.components[k] = sign * det;
    }

    return result;
  }

  get x(): number {
    return this.components[0] ?? 0;
  }
  set x(v: number) {
    if (this.dim > 0) this.components[0] = v;
  }

  get y(): number {
    return this.components[1] ?? 0;
  }
  set y(v: number) {
    if (this.dim > 1) this.components[1] = v;
  }

  get z(): number {
    return this.components[2] ?? 0;
  }
  set z(v: number) {
    if (this.dim > 2) this.components[2] = v;
  }

  get w(): number {
    return this.components[3] ?? 0;
  }
  set w(v: number) {
    if (this.dim > 3) this.components[3] = v;
  }

  getComponent(index: number): number {
    if (index < 0 || index >= this.dim) {
      throw new RangeError(`Component index ${index} out of bounds for ${this.dim}D vector`);
    }
    return this.components[index];
  }

  setComponent(index: number, value: number): this {
    if (index < 0 || index >= this.dim) {
      throw new RangeError(`Component index ${index} out of bounds for ${this.dim}D vector`);
    }
    this.components[index] = value;
    return this;
  }

  set(...values: number[]): this {
    const n = Math.min(this.dim, values.length);
    for (let i = 0; i < n; i++) {
      this.components[i] = values[i];
    }
    for (let i = n; i < this.dim; i++) {
      this.components[i] = 0;
    }
    return this;
  }

  setScalar(scalar: number): this {
    this.components.fill(scalar);
    return this;
  }

  copy(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.copy');
    this.components.set(v.components);
    return this;
  }

  clone(): VectorN {
    return new VectorN(this.components);
  }

  /**
   * Returns a new VectorN resized to `newDim`, truncating or padding with `fill`.
   */
  resize(newDim: number, fill = 0): VectorN {
    const out = new VectorN(newDim);
    const n = Math.min(this.dim, newDim);
    for (let i = 0; i < n; i++) {
      out.components[i] = this.components[i];
    }
    for (let i = n; i < newDim; i++) {
      out.components[i] = fill;
    }
    return out;
  }

  add(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.add');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) a[i] += b[i];
    return this;
  }

  addVectors(a: VectorN, b: VectorN): this {
    assertSameDimension(this.dim, a.dim, 'VectorN.addVectors');
    assertSameDimension(this.dim, b.dim, 'VectorN.addVectors');
    const out = this.components;
    const ac = a.components;
    const bc = b.components;
    for (let i = 0; i < this.dim; i++) out[i] = ac[i] + bc[i];
    return this;
  }

  addScaledVector(v: VectorN, s: number): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.addScaledVector');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) a[i] += b[i] * s;
    return this;
  }

  sub(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.sub');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) a[i] -= b[i];
    return this;
  }

  subVectors(a: VectorN, b: VectorN): this {
    assertSameDimension(this.dim, a.dim, 'VectorN.subVectors');
    assertSameDimension(this.dim, b.dim, 'VectorN.subVectors');
    const out = this.components;
    const ac = a.components;
    const bc = b.components;
    for (let i = 0; i < this.dim; i++) out[i] = ac[i] - bc[i];
    return this;
  }

  multiply(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.multiply');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) a[i] *= b[i];
    return this;
  }

  multiplyScalar(s: number): this {
    const a = this.components;
    for (let i = 0; i < this.dim; i++) a[i] *= s;
    return this;
  }

  divideScalar(s: number): this {
    return this.multiplyScalar(1 / s);
  }

  negate(): this {
    const a = this.components;
    for (let i = 0; i < this.dim; i++) a[i] = -a[i];
    return this;
  }

  dot(v: VectorN): number {
    assertSameDimension(this.dim, v.dim, 'VectorN.dot');
    const a = this.components;
    const b = v.components;
    let sum = 0;
    for (let i = 0; i < this.dim; i++) sum += a[i] * b[i];
    return sum;
  }

  lengthSq(): number {
    const a = this.components;
    let sum = 0;
    for (let i = 0; i < this.dim; i++) sum += a[i] * a[i];
    return sum;
  }

  length(): number {
    return Math.sqrt(this.lengthSq());
  }

  manhattanLength(): number {
    const a = this.components;
    let sum = 0;
    for (let i = 0; i < this.dim; i++) sum += Math.abs(a[i]);
    return sum;
  }

  normalize(): this {
    const len = this.length();
    return len > EPSILON ? this.divideScalar(len) : this.setScalar(0);
  }

  setLength(length: number): this {
    return this.normalize().multiplyScalar(length);
  }

  lerp(v: VectorN, alpha: number): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.lerp');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) a[i] = lerp(a[i], b[i], alpha);
    return this;
  }

  lerpVectors(v1: VectorN, v2: VectorN, alpha: number): this {
    assertSameDimension(this.dim, v1.dim, 'VectorN.lerpVectors');
    assertSameDimension(this.dim, v2.dim, 'VectorN.lerpVectors');
    const out = this.components;
    const a = v1.components;
    const b = v2.components;
    for (let i = 0; i < this.dim; i++) out[i] = lerp(a[i], b[i], alpha);
    return this;
  }

  distanceToSquared(v: VectorN): number {
    assertSameDimension(this.dim, v.dim, 'VectorN.distanceToSquared');
    const a = this.components;
    const b = v.components;
    let sum = 0;
    for (let i = 0; i < this.dim; i++) {
      const d = a[i] - b[i];
      sum += d * d;
    }
    return sum;
  }

  distanceTo(v: VectorN): number {
    return Math.sqrt(this.distanceToSquared(v));
  }

  min(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.min');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) if (b[i] < a[i]) a[i] = b[i];
    return this;
  }

  max(v: VectorN): this {
    assertSameDimension(this.dim, v.dim, 'VectorN.max');
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) if (b[i] > a[i]) a[i] = b[i];
    return this;
  }

  clamp(minVec: VectorN, maxVec: VectorN): this {
    assertSameDimension(this.dim, minVec.dim, 'VectorN.clamp');
    assertSameDimension(this.dim, maxVec.dim, 'VectorN.clamp');
    const a = this.components;
    const lo = minVec.components;
    const hi = maxVec.components;
    for (let i = 0; i < this.dim; i++) a[i] = clamp(a[i], lo[i], hi[i]);
    return this;
  }

  projectOnVector(v: VectorN): this {
    const denom = v.lengthSq();
    if (denom <= EPSILON) return this.setScalar(0);
    const scalar = this.dot(v) / denom;
    return this.copy(v).multiplyScalar(scalar);
  }

  reflect(normal: VectorN): this {
    assertSameDimension(this.dim, normal.dim, 'VectorN.reflect');
    const factor = 2 * this.dot(normal);
    return this.addScaledVector(normal, -factor);
  }

  angleTo(v: VectorN): number {
    const denom = Math.sqrt(this.lengthSq() * v.lengthSq());
    if (denom <= EPSILON) return Math.PI / 2;
    return Math.acos(clamp(this.dot(v) / denom, -1, 1));
  }

  /**
   * Transforms this N-D point by either an N x N linear matrix or an (N+1) x (N+1) homogeneous matrix.
   */
  applyMatrixN(m: MatrixN): this {
    m.transformPoint(this, this);
    return this;
  }

  /**
   * Transforms this N-D direction vector (ignoring translation for homogeneous matrices).
   */
  applyMatrixNDirection(m: MatrixN): this {
    m.transformDirection(this, this);
    return this;
  }

  /**
   * Rotates this vector by an N-D Geometric Algebra rotor.
   */
  applyRotor(rotor: RotorN): this {
    rotor.rotateVector(this, this);
    return this;
  }

  equals(v: VectorN, eps = 1e-6): boolean {
    if (this.dim !== v.dim) return false;
    const a = this.components;
    const b = v.components;
    for (let i = 0; i < this.dim; i++) {
      if (Math.abs(a[i] - b[i]) > eps) return false;
    }
    return true;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    const a = this.components;
    for (let i = 0; i < this.dim; i++) {
      a[i] = array[offset + i];
    }
    return this;
  }

  toArray(target: number[] | Float32Array | Float64Array = [], offset = 0): number[] | Float32Array | Float64Array {
    const a = this.components;
    for (let i = 0; i < this.dim; i++) {
      target[offset + i] = a[i];
    }
    return target;
  }

  toString(digits = 4): string {
    const parts: string[] = [];
    for (let i = 0; i < this.dim; i++) {
      parts.push(this.components[i].toFixed(digits));
    }
    return `VectorN(${parts.join(', ')})`;
  }
}

/**
 * Computes determinant of an n x n row-major matrix via Gaussian elimination with partial pivoting.
 */
function determinantRowMajor(src: Float64Array, n: number): number {
  const a = Float64Array.from(src);
  let det = 1;
  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let maxVal = Math.abs(a[i * n + i]);
    for (let r = i + 1; r < n; r++) {
      const val = Math.abs(a[r * n + i]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-14) return 0;
    if (pivotRow !== i) {
      for (let c = i; c < n; c++) {
        const tmp = a[i * n + c];
        a[i * n + c] = a[pivotRow * n + c];
        a[pivotRow * n + c] = tmp;
      }
      det = -det;
    }
    const pivot = a[i * n + i];
    det *= pivot;
    for (let r = i + 1; r < n; r++) {
      const factor = a[r * n + i] / pivot;
      for (let c = i + 1; c < n; c++) {
        a[r * n + c] -= factor * a[i * n + c];
      }
    }
  }
  return det;
}
