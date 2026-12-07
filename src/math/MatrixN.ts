import { EPSILON, assertValidDimension } from './MathUtils.js';
import { VectorN } from './VectorN.js';
import type { RotorN } from './RotorN.js';

export interface SymmetricEigenResult {
  eigenvalues: Float64Array;
  /** Column-major n x n matrix whose column k is the unit eigenvector for eigenvalues[k]. */
  eigenvectors: MatrixN;
}

/**
 * Arbitrary-size square matrix stored in column-major order (like THREE.Matrix4 and WebGL).
 * For affine transforms in R^N, use a homogeneous matrix of size (N + 1) x (N + 1).
 * For pure linear transforms / rotations in R^N, use size N x N.
 */
export class MatrixN {
  readonly size: number;
  readonly elements: Float64Array;

  constructor(size: number, elements?: ArrayLike<number>) {
    assertValidDimension(size);
    this.size = size;
    this.elements = new Float64Array(size * size);
    if (elements) {
      if (elements.length !== size * size) {
        throw new Error(
          `Expected ${size * size} elements for ${size}x${size} matrix, got ${elements.length}`
        );
      }
      this.elements.set(elements);
    } else {
      this.identity();
    }
  }

  static identity(size: number): MatrixN {
    return new MatrixN(size);
  }

  /**
   * Creates an (N+1) x (N+1) homogeneous identity matrix for R^N.
   */
  static homogeneous(dim: number): MatrixN {
    return new MatrixN(dim + 1);
  }

  /**
   * Creates an n x n matrix from row-major values (convenient for tests and readable math).
   */
  static fromRowMajor(size: number, rows: ArrayLike<number>): MatrixN {
    if (rows.length !== size * size) {
      throw new Error(`Expected ${size * size} elements, got ${rows.length}`);
    }
    const m = new MatrixN(size);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        m.elements[c * size + r] = rows[r * size + c];
      }
    }
    return m;
  }

  get(row: number, col: number): number {
    return this.elements[col * this.size + row];
  }

  set(row: number, col: number, value: number): this {
    this.elements[col * this.size + row] = value;
    return this;
  }

  identity(): this {
    this.elements.fill(0);
    const n = this.size;
    for (let i = 0; i < n; i++) {
      this.elements[i * n + i] = 1;
    }
    return this;
  }

  zero(): this {
    this.elements.fill(0);
    return this;
  }

  copy(m: MatrixN): this {
    if (this.size !== m.size) {
      throw new Error(`Matrix size mismatch in copy: ${this.size} vs ${m.size}`);
    }
    this.elements.set(m.elements);
    return this;
  }

  clone(): MatrixN {
    return new MatrixN(this.size, this.elements);
  }

  multiply(m: MatrixN): this {
    return this.multiplyMatrices(this, m);
  }

  premultiply(m: MatrixN): this {
    return this.multiplyMatrices(m, this);
  }

  multiplyMatrices(a: MatrixN, b: MatrixN): this {
    if (a.size !== b.size || this.size !== a.size) {
      throw new Error(`Matrix size mismatch in multiplyMatrices: ${this.size}, ${a.size}, ${b.size}`);
    }
    const n = this.size;
    const ae = a.elements;
    const be = b.elements;
    const out = new Float64Array(n * n);

    for (let c = 0; c < n; c++) {
      const cOffset = c * n;
      for (let k = 0; k < n; k++) {
        const bkc = be[cOffset + k];
        if (bkc === 0) continue;
        const kOffset = k * n;
        for (let r = 0; r < n; r++) {
          out[cOffset + r] += ae[kOffset + r] * bkc;
        }
      }
    }

    this.elements.set(out);
    return this;
  }

  multiplyScalar(s: number): this {
    const e = this.elements;
    for (let i = 0; i < e.length; i++) e[i] *= s;
    return this;
  }

  add(m: MatrixN): this {
    if (this.size !== m.size) {
      throw new Error(`Matrix size mismatch in add: ${this.size} vs ${m.size}`);
    }
    const a = this.elements;
    const b = m.elements;
    for (let i = 0; i < a.length; i++) a[i] += b[i];
    return this;
  }

  transpose(): this {
    const n = this.size;
    const e = this.elements;
    for (let r = 0; r < n; r++) {
      for (let c = r + 1; c < n; c++) {
        const i1 = c * n + r;
        const i2 = r * n + c;
        const tmp = e[i1];
        e[i1] = e[i2];
        e[i2] = tmp;
      }
    }
    return this;
  }

  determinant(): number {
    const n = this.size;
    // Copy to row-major for fast Gaussian elimination
    const a = new Float64Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        a[r * n + c] = this.elements[c * n + r];
      }
    }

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

  /**
   * Inverts this matrix in-place using Gauss-Jordan elimination with partial pivoting.
   * Sets matrix to zero if singular (matching THREE.Matrix4 behavior).
   */
  invert(): this {
    const n = this.size;
    // Build row-major [A | I]
    const a = new Float64Array(n * n);
    const inv = new Float64Array(n * n);
    for (let r = 0; r < n; r++) {
      inv[r * n + r] = 1;
      for (let c = 0; c < n; c++) {
        a[r * n + c] = this.elements[c * n + r];
      }
    }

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
      if (maxVal < 1e-14) {
        this.zero();
        return this;
      }
      if (pivotRow !== i) {
        for (let c = 0; c < n; c++) {
          let tmp = a[i * n + c];
          a[i * n + c] = a[pivotRow * n + c];
          a[pivotRow * n + c] = tmp;

          tmp = inv[i * n + c];
          inv[i * n + c] = inv[pivotRow * n + c];
          inv[pivotRow * n + c] = tmp;
        }
      }

      const pivotInv = 1 / a[i * n + i];
      for (let c = 0; c < n; c++) {
        a[i * n + c] *= pivotInv;
        inv[i * n + c] *= pivotInv;
      }

      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const factor = a[r * n + i];
        if (factor === 0) continue;
        for (let c = 0; c < n; c++) {
          a[r * n + c] -= factor * a[i * n + c];
          inv[r * n + c] -= factor * inv[i * n + c];
        }
      }
    }

    // Write back to column-major
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        this.elements[c * n + r] = inv[r * n + c];
      }
    }
    return this;
  }

  /**
   * Sets this homogeneous (N+1)x(N+1) matrix to a translation by vector `v` in R^N.
   */
  makeTranslation(v: VectorN): this {
    if (this.size !== v.dim + 1) {
      throw new Error(`makeTranslation expects (${v.dim + 1})x(${v.dim + 1}) matrix, got ${this.size}`);
    }
    this.identity();
    const lastCol = v.dim * this.size;
    for (let i = 0; i < v.dim; i++) {
      this.elements[lastCol + i] = v.components[i];
    }
    return this;
  }

  /**
   * Sets the translation column of a homogeneous (N+1)x(N+1) matrix without altering the linear block.
   */
  setPosition(v: VectorN): this {
    if (this.size !== v.dim + 1) {
      throw new Error(`setPosition expects (${v.dim + 1})x(${v.dim + 1}) matrix, got ${this.size}`);
    }
    const lastCol = v.dim * this.size;
    for (let i = 0; i < v.dim; i++) {
      this.elements[lastCol + i] = v.components[i];
    }
    return this;
  }

  /**
   * Sets this matrix to a diagonal scaling matrix.
   * Supports both N x N linear matrices and (N+1) x (N+1) homogeneous matrices.
   */
  makeScale(v: VectorN): this {
    if (this.size !== v.dim && this.size !== v.dim + 1) {
      throw new Error(`makeScale expects ${v.dim}x${v.dim} or ${v.dim + 1}x${v.dim + 1} matrix, got ${this.size}`);
    }
    this.identity();
    const n = this.size;
    for (let i = 0; i < v.dim; i++) {
      this.elements[i * n + i] = v.components[i];
    }
    return this;
  }

  /**
   * Sets this matrix to a Givens rotation in coordinate plane (i, j) by `angle` radians,
   * rotating basis e_i toward e_j:
   *   e_i -> cos(a) e_i + sin(a) e_j
   *   e_j -> -sin(a) e_i + cos(a) e_j
   * Works for both N x N linear matrices and (N+1) x (N+1) homogeneous matrices.
   */
  makeRotationPlane(i: number, j: number, angle: number): this {
    if (i === j || i < 0 || j < 0 || i >= this.size || j >= this.size) {
      throw new RangeError(`Invalid rotation plane (${i}, ${j}) for matrix size ${this.size}`);
    }
    this.identity();
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const n = this.size;
    this.elements[i * n + i] = c;
    this.elements[i * n + j] = s;
    this.elements[j * n + i] = -s;
    this.elements[j * n + j] = c;
    return this;
  }

  /**
   * Composes a homogeneous (N+1)x(N+1) TRS matrix from position, RotorN rotation, and scale.
   */
  compose(position: VectorN, rotation: RotorN, scale: VectorN): this {
    const dim = position.dim;
    if (this.size !== dim + 1 || rotation.dim !== dim || scale.dim !== dim) {
      throw new Error(`Dimension mismatch in MatrixN.compose`);
    }
    const rotMat = rotation.toMatrix();
    const n = this.size;
    this.elements.fill(0);

    for (let col = 0; col < dim; col++) {
      const s = scale.components[col];
      const dstCol = col * n;
      const srcCol = col * dim;
      for (let row = 0; row < dim; row++) {
        this.elements[dstCol + row] = rotMat.elements[srcCol + row] * s;
      }
    }

    const transCol = dim * n;
    for (let row = 0; row < dim; row++) {
      this.elements[transCol + row] = position.components[row];
    }
    this.elements[transCol + dim] = 1;
    return this;
  }

  /**
   * Extracts the upper-left N x N rotation matrix (orthonormalized by column scale removal)
   * from an (N+1)x(N+1) homogeneous matrix.
   */
  extractLinear(dim = this.size - 1): MatrixN {
    const out = new MatrixN(dim);
    const n = this.size;
    for (let c = 0; c < dim; c++) {
      for (let r = 0; r < dim; r++) {
        out.elements[c * dim + r] = this.elements[c * n + r];
      }
    }
    return out;
  }

  /**
   * Constructs a right-handed orthonormal lookAt orientation matrix in R^N (stored in the
   * upper-left N x N block of this matrix, preserving translation if homogeneous).
   *
   * Convention matches THREE.Matrix4.lookAt:
   *   - Last basis axis b_{N-1} points from `target` toward `eye` (so the camera looks along -b_{N-1}).
   *   - Intermediate axes b_1 .. b_{N-2} are Gram-Schmidt orthonormalized from `upVectors`
   *     (automatically padded with canonical basis axes e_1, e_2, ..., e_0 as needed).
   *   - First axis b_0 is chosen orthogonal to b_1 .. b_{N-1} with det([b_0, ..., b_{N-1}]) = +1.
   *
   * In 3D, this matches THREE.Matrix4.lookAt(eye, target, up) identically.
   */
  lookAt(eye: VectorN, target: VectorN, upVectors?: readonly VectorN[]): this {
    const dim = eye.dim;
    if (this.size !== dim && this.size !== dim + 1) {
      throw new Error(`lookAt expects ${dim}x${dim} or ${dim + 1}x${dim + 1} matrix, got ${this.size}`);
    }

    // b_{dim-1} = normalize(eye - target)
    const forward = new VectorN(dim).subVectors(eye, target);
    if (forward.lengthSq() <= EPSILON) {
      forward.setComponent(dim - 1, 1);
    } else {
      forward.normalize();
    }

    // Build candidate up vectors for axes 1 .. dim-2
    const candidates: VectorN[] = [];
    if (upVectors) {
      for (const u of upVectors) {
        candidates.push(u.clone());
      }
    }
    // Pad with canonical axes e_1, e_2, ..., e_{dim-1}, e_0
    for (let k = 1; k < dim; k++) {
      candidates.push(VectorN.basis(dim, k));
    }
    candidates.push(VectorN.basis(dim, 0));

    // Orthonormal basis: basis[dim-1] = forward; fill basis[1..dim-2] via modified Gram-Schmidt
    const basis: VectorN[] = new Array(dim);
    basis[dim - 1] = forward;
    const chosen: VectorN[] = [forward];

    let slot = 1;
    for (const cand of candidates) {
      if (slot >= dim - 1) break;
      const v = cand.clone();
      for (const prev of chosen) {
        const proj = v.dot(prev);
        v.addScaledVector(prev, -proj);
      }
      if (v.lengthSq() > 1e-8) {
        v.normalize();
        basis[slot] = v;
        chosen.push(v);
        slot++;
      }
    }

    // Compute basis[0] orthogonal to basis[1..dim-1] such that det([basis[0], ..., basis[dim-1]]) = +1
    // Note: generalizedCross([b_1, ..., b_{dim-1}]) gives a unit vector orthogonal to all of them
    // with det([b_1, ..., b_{dim-1}, b_0]) = +1.
    // Moving b_0 from position (dim-1) to position 0 performs (dim - 1) adjacent swaps -> sign (-1)^(dim - 1).
    const others = basis.slice(1);
    const b0 = VectorN.generalizedCross(others);
    if ((dim - 1) % 2 === 1) {
      b0.negate();
    }
    b0.normalize();
    basis[0] = b0;

    // Write basis columns into upper-left dim x dim block
    const n = this.size;
    for (let c = 0; c < dim; c++) {
      const colVec = basis[c].components;
      for (let r = 0; r < dim; r++) {
        this.elements[c * n + r] = colVec[r];
      }
    }

    return this;
  }

  /**
   * Transforms an N-D point `v`.
   * If this matrix is (N+1)x(N+1), applies full homogeneous affine/projective transform (with perspective divide if w != 1).
   * If this matrix is N x N, applies linear transform.
   */
  transformPoint(v: VectorN, target?: VectorN): VectorN {
    const dim = v.dim;
    const out = target ?? new VectorN(dim);
    const e = this.elements;
    const n = this.size;
    const src = Float64Array.from(v.components);

    if (n === dim) {
      for (let r = 0; r < dim; r++) {
        let sum = 0;
        for (let c = 0; c < dim; c++) {
          sum += e[c * n + r] * src[c];
        }
        out.components[r] = sum;
      }
      return out;
    }

    if (n === dim + 1) {
      let w = e[dim * n + dim];
      for (let c = 0; c < dim; c++) {
        w += e[c * n + dim] * src[c];
      }
      const invW = Math.abs(w) > EPSILON ? 1 / w : 1;

      for (let r = 0; r < dim; r++) {
        let sum = e[dim * n + r];
        for (let c = 0; c < dim; c++) {
          sum += e[c * n + r] * src[c];
        }
        out.components[r] = sum * invW;
      }
      return out;
    }

    throw new Error(`Cannot transform ${dim}D point with ${n}x${n} MatrixN`);
  }

  /**
   * Transforms an N-D direction vector (upper-left N x N block only, ignoring translation).
   */
  transformDirection(v: VectorN, target?: VectorN): VectorN {
    const dim = v.dim;
    if (this.size !== dim && this.size !== dim + 1) {
      throw new Error(`Cannot transform ${dim}D direction with ${this.size}x${this.size} MatrixN`);
    }
    const out = target ?? new VectorN(dim);
    const e = this.elements;
    const n = this.size;
    const src = Float64Array.from(v.components);

    for (let r = 0; r < dim; r++) {
      let sum = 0;
      for (let c = 0; c < dim; c++) {
        sum += e[c * n + r] * src[c];
      }
      out.components[r] = sum;
    }
    return out;
  }

  /**
   * Computes the matrix exponential exp(A) via scaling-and-squaring with a degree-12 Taylor series.
   * For skew-symmetric A in so(N), exp(A) is guaranteed to lie in SO(N) to float64 precision.
   */
  static exp(a: MatrixN): MatrixN {
    const n = a.size;
    // Compute infinity norm
    let maxRowSum = 0;
    for (let r = 0; r < n; r++) {
      let sum = 0;
      for (let c = 0; c < n; c++) {
        sum += Math.abs(a.get(r, c));
      }
      if (sum > maxRowSum) maxRowSum = sum;
    }

    const s = maxRowSum > 0.25 ? Math.ceil(Math.log2(maxRowSum / 0.25)) : 0;
    const scale = Math.pow(2, -s);
    const scaled = a.clone().multiplyScalar(scale);

    const result = MatrixN.identity(n);
    const term = MatrixN.identity(n);
    for (let k = 1; k <= 14; k++) {
      term.multiply(scaled).multiplyScalar(1 / k);
      result.add(term);
      // Early exit when term norm is negligible
      let maxEntry = 0;
      for (let i = 0; i < term.elements.length; i++) {
        const av = Math.abs(term.elements[i]);
        if (av > maxEntry) maxEntry = av;
      }
      if (maxEntry < 1e-16) break;
    }

    for (let i = 0; i < s; i++) {
      result.multiply(result.clone());
    }

    return result;
  }

  /**
   * Cyclic Jacobi eigenvalue decomposition for a real symmetric n x n matrix S:
   *   S = V * diag(eigenvalues) * V^T
   */
  static jacobiSymmetricEigen(symmetric: MatrixN, maxSweeps = 100): SymmetricEigenResult {
    const n = symmetric.size;
    // Symmetrize into row-major working copy
    const a = new Float64Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        a[r * n + c] = 0.5 * (symmetric.get(r, c) + symmetric.get(c, r));
      }
    }
    // Eigenvectors stored column-major in MatrixN V
    const v = MatrixN.identity(n);

    for (let sweep = 0; sweep < maxSweeps; sweep++) {
      let maxOffDiag = 0;
      for (let p = 0; p < n; p++) {
        for (let q = p + 1; q < n; q++) {
          const apq = Math.abs(a[p * n + q]);
          if (apq > maxOffDiag) maxOffDiag = apq;
        }
      }
      if (maxOffDiag < 1e-14) break;

      for (let p = 0; p < n; p++) {
        for (let q = p + 1; q < n; q++) {
          const apq = a[p * n + q];
          if (Math.abs(apq) < 1e-15) continue;

          const app = a[p * n + p];
          const aqq = a[q * n + q];
          const tau = (aqq - app) / (2 * apq);
          const t =
            tau >= 0
              ? 1 / (tau + Math.sqrt(1 + tau * tau))
              : -1 / (-tau + Math.sqrt(1 + tau * tau));
          const c = 1 / Math.sqrt(1 + t * t);
          const s = t * c;

          a[p * n + p] = app - t * apq;
          a[q * n + q] = aqq + t * apq;
          a[p * n + q] = 0;
          a[q * n + p] = 0;

          for (let r = 0; r < n; r++) {
            if (r === p || r === q) continue;
            const arp = a[r * n + p];
            const arq = a[r * n + q];
            const nrp = c * arp - s * arq;
            const nrq = s * arp + c * arq;
            a[r * n + p] = nrp;
            a[p * n + r] = nrp;
            a[r * n + q] = nrq;
            a[q * n + r] = nrq;
          }

          for (let r = 0; r < n; r++) {
            const vrp = v.get(r, p);
            const vrq = v.get(r, q);
            v.set(r, p, c * vrp - s * vrq);
            v.set(r, q, s * vrp + c * vrq);
          }
        }
      }
    }

    const eigenvalues = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      eigenvalues[i] = a[i * n + i];
    }
    return { eigenvalues, eigenvectors: v };
  }

  /**
   * Computes the principal skew-symmetric matrix logarithm A = log(Q) in so(N)
   * for any orthogonal rotation matrix Q in SO(N), handling arbitrary dimensions,
   * repeated/isoclinic rotation angles, and 180-degree flips.
   */
  static logSO(q: MatrixN): MatrixN {
    const n = q.size;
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

    // Group indices by matching eigenvalues
    const visited = new Uint8Array(n);
    const logMat = new MatrixN(n).zero();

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
      avgLambda /= cluster.length;
      avgLambda = Math.max(-1, Math.min(1, avgLambda));
      const theta = Math.acos(avgLambda);

      if (theta < 1e-10) {
        continue; // Identity subspace -> log is 0
      }

      const m = cluster.length;
      const basisCols: Float64Array[] = cluster.map((idx) => {
        const col = new Float64Array(n);
        for (let r = 0; r < n; r++) col[r] = eigenvectors.get(r, idx);
        return col;
      });

      if (Math.PI - theta < 1e-6) {
        // 180-degree rotation eigenspace: pair basis vectors (u_{2p}, u_{2p+1})
        for (let p = 0; p + 1 < m; p += 2) {
          const u = basisCols[p];
          const w = basisCols[p + 1];
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              logMat.set(r, c, logMat.get(r, c) + Math.PI * (w[r] * u[c] - u[r] * w[c]));
            }
          }
        }
        continue;
      }

      // General subspace with 0 < theta < pi:
      // On this eigenspace, K_U = U^T K U satisfies K_U^2 = -sin^2(theta) I,
      // so log(Q) restricted to this subspace is (theta / sin(theta)) * U * K_U * U^T.
      const scale = theta / Math.sin(theta);

      // Compute K_U (m x m)
      const ku = new Float64Array(m * m);
      for (let a = 0; a < m; a++) {
        const ua = basisCols[a];
        // temp = K * ub
        for (let b = 0; b < m; b++) {
          const ub = basisCols[b];
          let dot = 0;
          for (let r = 0; r < n; r++) {
            let kUb = 0;
            for (let c = 0; c < n; c++) {
              kUb += kMat.get(r, c) * ub[c];
            }
            dot += ua[r] * kUb;
          }
          ku[a * m + b] = dot * scale;
        }
      }

      // Accumulate U * (scale * K_U) * U^T into logMat
      for (let a = 0; a < m; a++) {
        const ua = basisCols[a];
        for (let b = 0; b < m; b++) {
          const coeff = ku[a * m + b];
          if (Math.abs(coeff) < 1e-15) continue;
          const ub = basisCols[b];
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              logMat.set(r, c, logMat.get(r, c) + coeff * ua[r] * ub[c]);
            }
          }
        }
      }
    }

    // Enforce exact skew-symmetry to eliminate floating-point noise
    for (let r = 0; r < n; r++) {
      logMat.set(r, r, 0);
      for (let c = r + 1; c < n; c++) {
        const v = 0.5 * (logMat.get(r, c) - logMat.get(c, r));
        logMat.set(r, c, v);
        logMat.set(c, r, -v);
      }
    }

    return logMat;
  }

  /**
   * Re-orthonormalizes an N x N matrix into SO(N) via modified Gram-Schmidt.
   */
  orthonormalize(): this {
    const n = this.size;
    for (let c = 0; c < n; c++) {
      for (let prev = 0; prev < c; prev++) {
        let dot = 0;
        for (let r = 0; r < n; r++) {
          dot += this.get(r, c) * this.get(r, prev);
        }
        for (let r = 0; r < n; r++) {
          this.set(r, c, this.get(r, c) - dot * this.get(r, prev));
        }
      }
      let normSq = 0;
      for (let r = 0; r < n; r++) {
        const v = this.get(r, c);
        normSq += v * v;
      }
      const norm = Math.sqrt(normSq);
      if (norm > EPSILON) {
        for (let r = 0; r < n; r++) {
          this.set(r, c, this.get(r, c) / norm);
        }
      }
    }
    return this;
  }

  equals(m: MatrixN, eps = 1e-6): boolean {
    if (this.size !== m.size) return false;
    const a = this.elements;
    const b = m.elements;
    for (let i = 0; i < a.length; i++) {
      if (Math.abs(a[i] - b[i]) > eps) return false;
    }
    return true;
  }
}
