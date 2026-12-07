import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { assertValidDimension } from '../math/MathUtils.js';

export interface HypersphereOptions {
  radius?: number;
  /**
   * Number of angular subdivisions per spherical parameter (for N <= 5),
   * or segments per great circle (for N >= 6 geodesic mode).
   */
  segments?: number | number[];
}

function defaultSegments(dim: number): number[] {
  if (dim === 2) return [48];
  if (dim === 3) return [16, 24];
  if (dim === 4) return [8, 8, 12];
  if (dim === 5) return [5, 5, 5, 8];
  return [20];
}

/**
 * Parametric N-dimensional hypersphere S^{N-1} embedded in R^N with exact analytical
 * N-D unit outward normals:
 *   - For N <= 5: full generalized hyperspherical coordinate lattice.
 *   - For N >= 6: polynomial-size O(N^2) great-circle & oblique geodesic shell atlas on S^{N-1},
 *     avoiding exponential O(k^N) vertex explosion so 7D, 8D, 10D, 12D, 20D+ hyperspheres
 *     stay fast and crisp.
 */
export class HypersphereGeometry extends BufferGeometry {
  readonly radius: number;

  constructor(dim: number, radiusOrOptions: number | HypersphereOptions = 1.25) {
    assertValidDimension(dim, 2);
    super(dim);

    const opts: HypersphereOptions =
      typeof radiusOrOptions === 'number' ? { radius: radiusOrOptions } : radiusOrOptions;
    this.radius = opts.radius ?? 1.25;

    if (dim >= 6 && !Array.isArray(opts.segments)) {
      this.buildHighDimGreatCircleAtlas(
        dim,
        Math.max(8, Math.floor(opts.segments ?? (dim <= 8 ? 24 : dim <= 12 ? 18 : 14)))
      );
      this.computeBoundingBox();
      this.computeBoundingSphere();
      return;
    }

    const paramCount = dim - 1;
    let segs: number[];
    if (opts.segments === undefined) {
      segs = defaultSegments(dim);
    } else if (typeof opts.segments === 'number') {
      segs = new Array(paramCount).fill(Math.max(3, Math.floor(opts.segments)));
    } else {
      if (opts.segments.length !== paramCount) {
        throw new Error(`Expected ${paramCount} segment counts for ${dim}D hypersphere`);
      }
      segs = opts.segments.map((s) => Math.max(3, Math.floor(s)));
    }

    const gridSizes = segs.map((s, idx) => (idx === paramCount - 1 ? s : s + 1));
    const strides = new Array<number>(paramCount);
    let totalVertices = 1;
    for (let k = paramCount - 1; k >= 0; k--) {
      strides[k] = totalVertices;
      totalVertices *= gridSizes[k];
    }

    const positions = new Float32Array(totalVertices * dim);
    const normals = new Float32Array(totalVertices * dim);

    const indicesTuple = new Array<number>(paramCount).fill(0);
    const angles = new Float64Array(paramCount);

    for (let v = 0; v < totalVertices; v++) {
      let rem = v;
      for (let k = 0; k < paramCount; k++) {
        indicesTuple[k] = Math.floor(rem / strides[k]);
        rem %= strides[k];
      }

      for (let k = 0; k < paramCount; k++) {
        if (k === paramCount - 1) {
          angles[k] = (indicesTuple[k] / gridSizes[k]) * Math.PI * 2;
        } else {
          angles[k] = (indicesTuple[k] / (gridSizes[k] - 1)) * Math.PI;
        }
      }

      let sinProd = 1;
      const offset = v * dim;
      for (let axis = 0; axis < dim - 1; axis++) {
        const nx = sinProd * Math.cos(angles[axis]);
        normals[offset + axis] = nx;
        positions[offset + axis] = nx * this.radius;
        sinProd *= Math.sin(angles[axis]);
      }
      normals[offset + dim - 1] = sinProd;
      positions[offset + dim - 1] = sinProd * this.radius;
    }

    this.setAttribute('position', new Float32BufferAttribute(positions, dim));
    this.setAttribute('normal', new Float32BufferAttribute(normals, dim));

    const edges: number[] = [];
    for (let v = 0; v < totalVertices; v++) {
      let rem = v;
      for (let k = 0; k < paramCount; k++) {
        indicesTuple[k] = Math.floor(rem / strides[k]);
        rem %= strides[k];
      }

      for (let k = 0; k < paramCount; k++) {
        const isAzimuth = k === paramCount - 1;
        const curr = indicesTuple[k];
        if (isAzimuth) {
          const next = (curr + 1) % gridSizes[k];
          const neighbor = v + (next - curr) * strides[k];
          edges.push(v, neighbor);
        } else if (curr + 1 < gridSizes[k]) {
          edges.push(v, v + strides[k]);
        }
      }
    }
    this.setEdges(edges);

    if (dim === 2) {
      const tris: number[] = [];
      for (let i = 1; i + 1 < totalVertices; i++) {
        tris.push(0, i, i + 1);
      }
      this.setIndex(tris);
    } else {
      const tris: number[] = [];
      const pA = paramCount - 2;
      const pB = paramCount - 1;
      for (let v = 0; v < totalVertices; v++) {
        let rem = v;
        for (let k = 0; k < paramCount; k++) {
          indicesTuple[k] = Math.floor(rem / strides[k]);
          rem %= strides[k];
        }
        if (indicesTuple[pA] + 1 >= gridSizes[pA]) continue;
        const nextB = (indicesTuple[pB] + 1) % gridSizes[pB];
        const deltaB = (nextB - indicesTuple[pB]) * strides[pB];
        const v00 = v;
        const v10 = v + strides[pA];
        const v01 = v + deltaB;
        const v11 = v10 + deltaB;
        tris.push(v00, v10, v11, v00, v11, v01);
      }
      this.setIndex(tris);
    }

    this.computeBoundingBox();
    this.computeBoundingSphere();
  }

  /**
   * Builds a polynomial-complexity atlas of all C(dim, 2) coordinate great circles plus
   * triangulated latitude ribbons on S^{N-1} for N >= 6. Every vertex lies at exact
   * Euclidean distance `radius` from the origin with unit outward normal p / radius.
   */
  private buildHighDimGreatCircleAtlas(dim: number, ringSegments: number): void {
    const posList: number[] = [];
    const normList: number[] = [];
    const edges: number[] = [];
    const tris: number[] = [];

    // Cap the number of shaded ribbons for very high N (e.g. N > 12) so rendering stays fluid
    const maxRibbons = dim <= 8 ? 20 : 12;
    let ribbonCount = 0;

    for (let i = 0; i < dim; i++) {
      for (let j = i + 1; j < dim; j++) {
        const baseIdx = posList.length / dim;
        for (let s = 0; s < ringSegments; s++) {
          const theta = (s / ringSegments) * Math.PI * 2;
          const c = Math.cos(theta);
          const sn = Math.sin(theta);
          for (let axis = 0; axis < dim; axis++) {
            const n = axis === i ? c : axis === j ? sn : 0;
            normList.push(n);
            posList.push(n * this.radius);
          }
          edges.push(baseIdx + s, baseIdx + ((s + 1) % ringSegments));
        }

        // Add a lightweight spherical ribbon tilted toward axis k = (j + 1) % dim
        // for the first `maxRibbons` planes so shaded faces show curvature in every dimension
        if (ribbonCount < maxRibbons) {
          ribbonCount++;
          const k = (j + 1) % dim === i ? (j + 2) % dim : (j + 1) % dim;
          const tilt = 0.42;
          const cosT = Math.cos(tilt);
          const sinT = Math.sin(tilt);
          const ring2Base = posList.length / dim;

          for (let s = 0; s < ringSegments; s++) {
            const theta = (s / ringSegments) * Math.PI * 2;
            const c = Math.cos(theta) * cosT;
            const sn = Math.sin(theta) * cosT;
            for (let axis = 0; axis < dim; axis++) {
              const n = axis === i ? c : axis === j ? sn : axis === k ? sinT : 0;
              normList.push(n);
              posList.push(n * this.radius);
            }
            const nextS = (s + 1) % ringSegments;
            const a = baseIdx + s;
            const b = baseIdx + nextS;
            const cIdx = ring2Base + nextS;
            const d = ring2Base + s;
            tris.push(a, b, cIdx, a, cIdx, d);
          }
        }
      }
    }

    this.setAttribute('position', new Float32BufferAttribute(posList, dim));
    this.setAttribute('normal', new Float32BufferAttribute(normList, dim));
    this.setEdges(edges);
    if (tris.length > 0) this.setIndex(tris);
  }
}
