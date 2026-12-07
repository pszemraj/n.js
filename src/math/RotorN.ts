import { EPSILON, assertSameDimension, assertValidDimension } from './MathUtils.js';
import { MatrixN } from './MatrixN.js';
import { PlaneRotation, PlaneRotationSet } from './PlaneRotation.js';
import { VectorN } from './VectorN.js';

/**
 * Maximum dimension for dense/exact Cl(N, 0) multivector storage (2^(N-1) <= 128 blades).
 * Above MAX_GA_DIM, RotorN transparently switches to an exact SO(N) matrix representation
 * with O(N^2) memory while preserving the identical public API (including exact geodesic slerp).
 */
export const MAX_GA_DIM = 8;

function popcount(x: number): number {
  let n = x;
  let c = 0;
  while (n !== 0) {
    n &= n - 1;
    c++;
  }
  return c;
}

/**
 * Sign of basis blade product e_a * e_b in Euclidean Clifford algebra Cl(N, 0),
 * where e_k^2 = +1 and e_i e_j = -e_j e_i.
 */
function bladeProductSign(a: number, b: number): number {
  let swaps = 0;
  let mask = a >> 1;
  while (mask !== 0) {
    swaps += popcount(mask & b);
    mask >>= 1;
  }
  return (swaps & 1) === 0 ? 1 : -1;
}

/**
 * Reverse sign of a grade-k basis blade: (-1)^(k(k-1)/2).
 */
function bladeReverseSign(mask: number): number {
  const k = popcount(mask);
  return ((k * (k - 1)) >> 1) & 1 ? -1 : 1;
}

/**
 * Arbitrary-dimensional rotation representation (generalizing THREE.Quaternion to R^N).
 *
 * - For N <= 8: exact Geometric Algebra rotor in the even subalgebra Cl^+(N, 0)
 *   (N=2: complex spinor; N=3: quaternion; N=4: 8-component Spin(4) rotor; ... up to N=8).
 *   Supports exact geometric product, blade inspection, and sandwich product v' = R v R~.
 * - For N > 8: seamlessly backed by SO(N) orthogonal matrix representation with O(N^2) storage
 *   and exact Lie-group geodesic interpolation.
 */
export class RotorN {
  readonly dim: number;
  readonly usesGeometricAlgebra: boolean;

  /**
   * Sparse map of non-zero even-grade basis blade bitmasks -> coefficient (for dim <= MAX_GA_DIM).
   * Mask 0 is the scalar part; mask (1<<i)|(1<<j) is the bivector e_i e_j (i < j).
   */
  private blades: Map<number, number> | null;

  /**
   * Orthogonal SO(N) matrix fallback for dim > MAX_GA_DIM.
   */
  private matrixFallback: MatrixN | null;

  constructor(dim: number) {
    assertValidDimension(dim);
    this.dim = dim;
    this.usesGeometricAlgebra = dim <= MAX_GA_DIM;
    if (this.usesGeometricAlgebra) {
      this.blades = new Map([[0, 1]]);
      this.matrixFallback = null;
    } else {
      this.blades = null;
      this.matrixFallback = MatrixN.identity(dim);
    }
  }

  static identity(dim: number): RotorN {
    return new RotorN(dim);
  }

  /**
   * Creates a simple rotor rotating by `angle` radians in the (i, j) coordinate plane
   * (rotating e_i toward e_j): R = cos(angle/2) - sin(angle/2) * e_i e_j.
   */
  static fromPlaneAngle(dim: number, i: number, j: number, angle: number): RotorN {
    return new RotorN(dim).setFromPlaneAngle(i, j, angle);
  }

  /**
   * Creates the shortest-arc simple rotor rotating unit direction `from` onto `to`.
   */
  static fromUnitVectors(from: VectorN, to: VectorN): RotorN {
    assertSameDimension(from.dim, to.dim, 'RotorN.fromUnitVectors');
    return new RotorN(from.dim).setFromUnitVectors(from, to);
  }

  /**
   * Creates a rotor from an SO(N) rotation matrix (or the upper-left N x N block of a homogeneous matrix).
   */
  static fromMatrix(m: MatrixN, dim = m.size): RotorN {
    return new RotorN(dim).setFromMatrix(m);
  }

  /**
   * Creates a rotor by composing a sequence of PlaneRotations or a PlaneRotationSet.
   */
  static fromPlaneRotations(dim: number, rotations: PlaneRotationSet | readonly PlaneRotation[]): RotorN {
    return new RotorN(dim).setFromPlaneRotations(rotations);
  }

  identity(): this {
    if (this.blades) {
      this.blades.clear();
      this.blades.set(0, 1);
    } else {
      this.matrixFallback!.identity();
    }
    return this;
  }

  copy(r: RotorN): this {
    assertSameDimension(this.dim, r.dim, 'RotorN.copy');
    if (this.blades && r.blades) {
      this.blades.clear();
      for (const [k, v] of r.blades) {
        this.blades.set(k, v);
      }
    } else {
      this.matrixFallback!.copy(r.matrixFallback!);
    }
    return this;
  }

  clone(): RotorN {
    return new RotorN(this.dim).copy(this);
  }

  /**
   * Returns a read-only snapshot of the Geometric Algebra multivector blades (dim <= 8).
   */
  getBlades(): ReadonlyMap<number, number> {
    if (!this.blades) {
      throw new Error(`Multivector blade inspection is only available for dim <= ${MAX_GA_DIM}`);
    }
    return this.blades;
  }

  /**
   * Returns the scalar component (grade 0) of the rotor (dim <= 8).
   */
  get scalar(): number {
    return this.blades ? (this.blades.get(0) ?? 0) : 1;
  }

  /**
   * Sets this rotor to a simple rotation by `angle` radians in coordinate plane (i, j)
   * rotating e_i toward e_j.
   */
  setFromPlaneAngle(i: number, j: number, angle: number): this {
    if (i < 0 || j < 0 || i >= this.dim || j >= this.dim || i === j) {
      throw new RangeError(`Invalid rotation plane (${i}, ${j}) for ${this.dim}D rotor`);
    }
    if (this.blades) {
      this.blades.clear();
      const half = angle * 0.5;
      const c = Math.cos(half);
      const s = Math.sin(half);
      if (Math.abs(c) > 1e-15) this.blades.set(0, c);
      if (Math.abs(s) > 1e-15) {
        // Canonical blade mask has i < j: e_i e_j = -e_j e_i
        const sign = i < j ? -1 : 1;
        this.blades.set((1 << i) | (1 << j), sign * s);
      }
      if (this.blades.size === 0) this.blades.set(0, 1);
    } else {
      this.matrixFallback!.makeRotationPlane(i, j, angle);
    }
    return this;
  }

  /**
   * Sets this rotor to a simple rotation in the 2-plane spanned by orthonormal vectors (u, v),
   * rotating u toward v by `angle` radians: R = cos(angle/2) - sin(angle/2) * (u ^ v).
   */
  setFromOrthonormalPlane(u: VectorN, v: VectorN, angle: number): this {
    assertSameDimension(this.dim, u.dim, 'RotorN.setFromOrthonormalPlane');
    assertSameDimension(this.dim, v.dim, 'RotorN.setFromOrthonormalPlane');

    if (this.blades) {
      this.blades.clear();
      const half = angle * 0.5;
      const c = Math.cos(half);
      const s = Math.sin(half);
      if (Math.abs(c) > 1e-15) this.blades.set(0, c);

      // Compute wedge product u ^ v = sum_{i < j} (u_i v_j - u_j v_i) e_i e_j
      const uc = u.components;
      const vc = v.components;
      for (let i = 0; i < this.dim; i++) {
        for (let j = i + 1; j < this.dim; j++) {
          const biv = uc[i] * vc[j] - uc[j] * vc[i];
          const coeff = -s * biv;
          if (Math.abs(coeff) > 1e-15) {
            this.blades.set((1 << i) | (1 << j), coeff);
          }
        }
      }
      if (this.blades.size === 0) this.blades.set(0, 1);
    } else {
      // Rodrigues-style formula in R^N for plane (u, v):
      // Q = I + sin(a)(v u^T - u v^T) + (cos(a) - 1)(u u^T + v v^T)
      const q = this.matrixFallback!;
      q.identity();
      const c1 = Math.cos(angle) - 1;
      const s = Math.sin(angle);
      const uc = u.components;
      const vc = v.components;
      for (let r = 0; r < this.dim; r++) {
        for (let col = 0; col < this.dim; col++) {
          const delta =
            s * (vc[r] * uc[col] - uc[r] * vc[col]) +
            c1 * (uc[r] * uc[col] + vc[r] * vc[col]);
          q.set(r, col, q.get(r, col) + delta);
        }
      }
    }
    return this;
  }

  /**
   * Sets this rotor to the shortest rotation mapping unit vector `from` to unit vector `to`.
   */
  setFromUnitVectors(from: VectorN, to: VectorN): this {
    assertSameDimension(this.dim, from.dim, 'RotorN.setFromUnitVectors');
    assertSameDimension(this.dim, to.dim, 'RotorN.setFromUnitVectors');

    const a = from.clone().normalize();
    const b = to.clone().normalize();
    const dot = Math.max(-1, Math.min(1, a.dot(b)));

    if (dot > 1 - 1e-12) {
      return this.identity();
    }

    if (dot < -1 + 1e-12) {
      // 180-degree flip: find any unit vector orthogonal to `a`
      if (this.dim < 2) return this.identity();
      let minAxis = 0;
      let minAbs = Math.abs(a.components[0]);
      for (let k = 1; k < this.dim; k++) {
        const av = Math.abs(a.components[k]);
        if (av < minAbs) {
          minAbs = av;
          minAxis = k;
        }
      }
      const ortho = VectorN.basis(this.dim, minAxis);
      ortho.addScaledVector(a, -ortho.dot(a)).normalize();
      return this.setFromOrthonormalPlane(a, ortho, Math.PI);
    }

    const angle = Math.acos(dot);
    const ortho = b.clone().addScaledVector(a, -dot).normalize();
    return this.setFromOrthonormalPlane(a, ortho, angle);
  }

  setFromPlaneRotations(rotations: PlaneRotationSet | readonly PlaneRotation[]): this {
    this.identity();
    const entries = rotations instanceof PlaneRotationSet ? rotations.entries() : rotations;
    const temp = new RotorN(this.dim);
    for (const { i, j, angle } of entries) {
      if (Math.abs(angle) < 1e-15) continue;
      temp.setFromPlaneAngle(i, j, angle);
      this.multiply(temp);
    }
    return this;
  }

  /**
   * Sets this rotor to represent the rotation matrix `m` in SO(N).
   * Uses the exact spectral decomposition of the symmetric/skew parts of M to factor
   * M into commuting simple 2-plane rotations, producing an exact Spin(N) rotor.
   */
  setFromMatrix(m: MatrixN): this {
    const q = m.size === this.dim ? m.clone() : m.extractLinear(this.dim);

    if (!this.blades) {
      this.matrixFallback!.copy(q).orthonormalize();
      return this;
    }

    // Decompose Q via S = (Q + Q^T)/2 and K = (Q - Q^T)/2 into commuting simple 2-planes
    const n = this.dim;
    const sMat = new MatrixN(n).zero();
    const kMat = new MatrixN(n).zero();
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const qrc = q.get(r, c);
        const qcr = q.get(c, r);
        sMat.set(r, c, 0.5 * (qrc + qcr));
        kMat.set(r, c, 0.5 * (qrc - qcr));
      }
    }

    const { eigenvalues, eigenvectors } = MatrixN.jacobiSymmetricEigen(sMat);
    const visited = new Uint8Array(n);
    this.identity();
    const stepRotor = new RotorN(n);

    for (let i = 0; i < n; i++) {
      if (visited[i]) continue;
      const cluster: number[] = [i];
      visited[i] = 1;
      for (let j = i + 1; j < n; j++) {
        if (!visited[j] && Math.abs(eigenvalues[j] - eigenvalues[i]) < 1e-6) {
          cluster.push(j);
          visited[j] = 1;
        }
      }

      let avgLambda = 0;
      for (const idx of cluster) avgLambda += eigenvalues[idx];
      avgLambda = Math.max(-1, Math.min(1, avgLambda / cluster.length));
      const theta = Math.acos(avgLambda);

      if (theta < 1e-10) continue;

      // Extract orthonormal basis of this eigenspace
      const basis: VectorN[] = cluster.map((idx) => {
        const v = new VectorN(n);
        for (let r = 0; r < n; r++) v.components[r] = eigenvectors.get(r, idx);
        return v;
      });

      if (Math.PI - theta < 1e-6) {
        // 180-degree eigenspace: pair basis vectors (2p, 2p+1)
        for (let p = 0; p + 1 < basis.length; p += 2) {
          stepRotor.setFromOrthonormalPlane(basis[p], basis[p + 1], Math.PI);
          this.multiply(stepRotor);
        }
        continue;
      }

      // General eigenspace (including degenerate / isoclinic rotations of dimension 2m):
      // J = (1 / sin(theta)) * K maps any unit vector u in this subspace to an orthogonal
      // unit vector v = J u, spanning a Q-invariant 2-plane with rotation angle +theta.
      const invSin = 1 / Math.sin(theta);
      const used: VectorN[] = [];

      for (const candidate of basis) {
        const u = candidate.clone();
        for (const prev of used) {
          u.addScaledVector(prev, -u.dot(prev));
        }
        if (u.lengthSq() < 1e-8) continue;
        u.normalize();

        const v = kMat.transformDirection(u).multiplyScalar(invSin);
        // Project out any tiny numerical components along previously used vectors and u
        v.addScaledVector(u, -v.dot(u));
        for (const prev of used) {
          v.addScaledVector(prev, -v.dot(prev));
        }
        if (v.lengthSq() < 1e-8) continue;
        v.normalize();

        used.push(u, v);
        stepRotor.setFromOrthonormalPlane(u, v, theta);
        this.multiply(stepRotor);
      }
    }

    return this.normalize();
  }

  /**
   * Geometric product: this = this * other.
   * Composition order matches matrix multiplication:
   *   (R1 * R2) applied to v equals R1 applied to (R2 applied to v).
   */
  multiply(other: RotorN): this {
    return this.multiplyRotors(this, other);
  }

  premultiply(other: RotorN): this {
    return this.multiplyRotors(other, this);
  }

  multiplyRotors(a: RotorN, b: RotorN): this {
    assertSameDimension(this.dim, a.dim, 'RotorN.multiplyRotors');
    assertSameDimension(this.dim, b.dim, 'RotorN.multiplyRotors');

    if (this.blades && a.blades && b.blades) {
      const result = new Map<number, number>();
      for (const [maskA, valA] of a.blades) {
        for (const [maskB, valB] of b.blades) {
          const outMask = maskA ^ maskB;
          const sign = bladeProductSign(maskA, maskB);
          const next = (result.get(outMask) ?? 0) + sign * valA * valB;
          result.set(outMask, next);
        }
      }
      this.blades.clear();
      for (const [mask, val] of result) {
        if (Math.abs(val) > 1e-15) {
          this.blades.set(mask, val);
        }
      }
      if (this.blades.size === 0) this.blades.set(0, 1);
    } else {
      this.matrixFallback!.multiplyMatrices(a.matrixFallback!, b.matrixFallback!);
    }
    return this;
  }

  /**
   * Convenience: right-multiplies this rotor by a simple plane rotation in (i, j) by `angle`.
   */
  rotatePlane(i: number, j: number, angle: number): this {
    const step = RotorN.fromPlaneAngle(this.dim, i, j, angle);
    return this.multiply(step);
  }

  /**
   * Reverses the rotor (R~ = R^{-1} for unit rotors in Spin(N)).
   */
  reverse(): this {
    if (this.blades) {
      for (const [mask, val] of this.blades) {
        const sign = bladeReverseSign(mask);
        if (sign < 0) this.blades.set(mask, -val);
      }
    } else {
      this.matrixFallback!.transpose();
    }
    return this;
  }

  /**
   * Alias for reverse() (since unit rotors satisfy R^{-1} = R~).
   */
  invert(): this {
    return this.reverse();
  }

  /**
   * Normalizes the rotor to unit magnitude.
   */
  normalize(): this {
    if (this.blades) {
      let normSq = 0;
      for (const val of this.blades.values()) {
        normSq += val * val;
      }
      const norm = Math.sqrt(normSq);
      if (norm <= EPSILON) {
        return this.identity();
      }
      const inv = 1 / norm;
      for (const [mask, val] of this.blades) {
        this.blades.set(mask, val * inv);
      }
    } else {
      this.matrixFallback!.orthonormalize();
    }
    return this;
  }

  /**
   * Rotates vector `v` using the Geometric Algebra sandwich product v' = R v R~
   * (or Q * v for dim > MAX_GA_DIM).
   */
  rotateVector(v: VectorN, target?: VectorN): VectorN {
    assertSameDimension(this.dim, v.dim, 'RotorN.rotateVector');
    const out = target ?? new VectorN(this.dim);

    if (!this.blades) {
      return this.matrixFallback!.transformDirection(v, out);
    }

    const blades = this.blades;

    // Step 1: intermediate multivector M = R * v (odd grades)
    const rv = new Map<number, number>();
    const vc = v.components;
    for (let k = 0; k < this.dim; k++) {
      const vk = vc[k];
      if (vk === 0) continue;
      const vMask = 1 << k;
      for (const [rMask, rVal] of blades) {
        const outMask = rMask ^ vMask;
        const sign = bladeProductSign(rMask, vMask);
        rv.set(outMask, (rv.get(outMask) ?? 0) + sign * rVal * vk);
      }
    }

    // Step 2: vector (grade-1) part of M * R~
    const res = new Float64Array(this.dim);
    for (const [mMask, mVal] of rv) {
      if (Math.abs(mVal) < 1e-16) continue;
      for (const [rMask, rVal] of blades) {
        const outMask = mMask ^ rMask;
        // Only grade-1 basis blades (powers of 2) survive in R v R~
        if (outMask !== 0 && (outMask & (outMask - 1)) === 0) {
          const axis = 31 - Math.clz32(outMask);
          const sign = bladeProductSign(mMask, rMask) * bladeReverseSign(rMask);
          res[axis] += sign * mVal * rVal;
        }
      }
    }

    out.components.set(res);
    return out;
  }

  /**
   * Converts this rotor to an N x N orthogonal rotation matrix in SO(N).
   */
  toMatrix(target?: MatrixN): MatrixN {
    const out = target ?? new MatrixN(this.dim);
    if (out.size !== this.dim) {
      throw new Error(`RotorN.toMatrix expects ${this.dim}x${this.dim} matrix, got ${out.size}`);
    }

    if (!this.blades) {
      return out.copy(this.matrixFallback!);
    }

    const basis = new VectorN(this.dim);
    const rotated = new VectorN(this.dim);
    for (let col = 0; col < this.dim; col++) {
      basis.setScalar(0).setComponent(col, 1);
      this.rotateVector(basis, rotated);
      for (let row = 0; row < this.dim; row++) {
        out.set(row, col, rotated.components[row]);
      }
    }
    return out;
  }

  /**
   * Exact geodesic spherical linear interpolation on SO(N) between `this` and `target`:
   *   R(t) = R_0 * exp(t * log(R_0^T * R_1))
   * Reduces identically to quaternion slerp in 3D and generalizes seamlessly to any N >= 2.
   */
  slerp(target: RotorN, t: number): this {
    assertSameDimension(this.dim, target.dim, 'RotorN.slerp');
    if (t <= 0) return this;
    if (t >= 1) return this.copy(target);

    const q0 = this.toMatrix();
    const q1 = target.toMatrix();
    const rel = q0.clone().transpose().multiply(q1);
    const logRel = MatrixN.logSO(rel).multiplyScalar(t);
    const interp = q0.multiply(MatrixN.exp(logRel));
    return this.setFromMatrix(interp);
  }

  /**
   * Tests whether two rotors represent the same rotation in SO(N) (accounting for the
   * double-cover R === -R in Spin(N)).
   */
  equals(other: RotorN, eps = 1e-6): boolean {
    if (this.dim !== other.dim) return false;
    return this.toMatrix().equals(other.toMatrix(), eps);
  }
}
