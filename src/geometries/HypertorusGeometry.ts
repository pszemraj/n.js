import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { assertValidDimension } from '../math/MathUtils.js';

export interface HypertorusOptions {
  majorRadius?: number;
  minorRadius?: number;
  uSegments?: number;
  vSegments?: number;
}

/**
 * Generalized N-dimensional torus:
 *   - 2D: regular circle
 *   - 3D: classic 3D torus in R^3
 *   - 4D: Clifford torus S^1(R) x S^1(r) embedded in S^3 subset R^4
 *   - N >= 5: generalized multi-plane torus embedding (S^1 x S^1) spanning all N axes
 *             via harmonic coupling into higher dimensions so every plane rotation reveals structure.
 */
export class HypertorusGeometry extends BufferGeometry {
  readonly majorRadius: number;
  readonly minorRadius: number;

  constructor(dim: number, options: HypertorusOptions = {}) {
    assertValidDimension(dim, 2);
    super(dim);

    this.majorRadius = options.majorRadius ?? 1.05;
    this.minorRadius = options.minorRadius ?? (dim === 3 ? 0.38 : 0.85);
    const uSegs = Math.max(6, options.uSegments ?? (dim <= 4 ? 28 : 22));
    const vSegs = Math.max(6, options.vSegments ?? (dim <= 4 ? 20 : 16));

    if (dim === 2) {
      const positions = new Float32Array(uSegs * 2);
      const edges: number[] = [];
      const tris: number[] = [];
      for (let i = 0; i < uSegs; i++) {
        const a = (i / uSegs) * Math.PI * 2;
        positions[i * 2] = Math.cos(a) * this.majorRadius;
        positions[i * 2 + 1] = Math.sin(a) * this.majorRadius;
        edges.push(i, (i + 1) % uSegs);
        if (i >= 1 && i + 1 < uSegs) tris.push(0, i, i + 1);
      }
      this.setAttribute('position', new Float32BufferAttribute(positions, 2));
      this.setEdges(edges);
      this.setIndex(tris);
      this.computeBoundingBox();
      this.computeBoundingSphere();
      return;
    }

    const total = uSegs * vSegs;
    const positions = new Float32Array(total * dim);
    const normals = new Float32Array(total * dim);
    const R = this.majorRadius;
    const r = this.minorRadius;

    for (let iu = 0; iu < uSegs; iu++) {
      const u = (iu / uSegs) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);

      for (let iv = 0; iv < vSegs; iv++) {
        const v = (iv / vSegs) * Math.PI * 2;
        const cv = Math.cos(v);
        const sv = Math.sin(v);
        const idx = iu * vSegs + iv;
        const offset = idx * dim;

        if (dim === 3) {
          positions[offset] = (R + r * cv) * cu;
          positions[offset + 1] = (R + r * cv) * su;
          positions[offset + 2] = r * sv;

          normals[offset] = cv * cu;
          normals[offset + 1] = cv * su;
          normals[offset + 2] = sv;
        } else if (dim === 4) {
          // Exact Clifford torus S^1(R) x S^1(r) in R^4
          positions[offset] = R * cu;
          positions[offset + 1] = R * su;
          positions[offset + 2] = r * cv;
          positions[offset + 3] = r * sv;

          // Outward radial normal on S^3
          const invLen = 1 / Math.hypot(R, r);
          normals[offset] = R * cu * invLen;
          normals[offset + 1] = R * su * invLen;
          normals[offset + 2] = r * cv * invLen;
          normals[offset + 3] = r * sv * invLen;
        } else {
          // General N >= 5 torus: pairs of axes carry harmonic circles (u, v, u+v, u-v, ...)
          // Normalized so all points lie smoothly within radius ~ R
          const pairCount = Math.ceil(dim / 2);
          const scale = (R * 1.25) / Math.sqrt(pairCount);
          let normSq = 0;
          for (let axis = 0; axis < dim; axis++) {
            const pairIdx = Math.floor(axis / 2);
            const isSin = axis % 2 === 1;
            let angle: number;
            if (pairIdx === 0) angle = u;
            else if (pairIdx === 1) angle = v;
            else if (pairIdx % 2 === 0) angle = u + (pairIdx - 1) * v;
            else angle = (pairIdx - 1) * u - v;

            const val = (isSin ? Math.sin(angle) : Math.cos(angle)) * scale;
            positions[offset + axis] = val;
            normSq += val * val;
          }
          const invNorm = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 1;
          for (let axis = 0; axis < dim; axis++) {
            normals[offset + axis] = positions[offset + axis] * invNorm;
          }
        }
      }
    }

    this.setAttribute('position', new Float32BufferAttribute(positions, dim));
    this.setAttribute('normal', new Float32BufferAttribute(normals, dim));

    const edges: number[] = [];
    const tris: number[] = [];
    for (let iu = 0; iu < uSegs; iu++) {
      const nextU = (iu + 1) % uSegs;
      for (let iv = 0; iv < vSegs; iv++) {
        const nextV = (iv + 1) % vSegs;
        const a = iu * vSegs + iv;
        const b = nextU * vSegs + iv;
        const c = nextU * vSegs + nextV;
        const d = iu * vSegs + nextV;
        edges.push(a, b, a, d);
        tris.push(a, b, c, a, c, d);
      }
    }

    this.setEdges(edges);
    this.setIndex(tris);
    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}
