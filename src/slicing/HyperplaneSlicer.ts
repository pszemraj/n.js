import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { Hyperplane } from '../math/Hyperplane.js';
import { MatrixN } from '../math/MatrixN.js';
import { VectorN } from '../math/VectorN.js';
import { assertSameDimension } from '../math/MathUtils.js';

export interface SliceOptions {
  /**
   * Optional world transform applied to the source geometry's vertices before slicing.
   */
  worldMatrix?: MatrixN;
  /**
   * When true, projects sliced coordinates into the intrinsic (N-1)-D coordinate frame
   * of the hyperplane, returning a BufferGeometry of dimension N - 1.
   * When false (default), keeps coordinates embedded in R^N (dimension N).
   */
  reduceDimension?: boolean;
  /**
   * Deduplication tolerance for merging coincident intersection vertices (default 1e-5).
   */
  weldTolerance?: number;
}

/**
 * Generates all monotone lattice paths on a (p x m) grid from (0, 0) to (p-1, m-1),
 * yielding the exact Freudenthal/Kuhn triangulation of Delta^{p-1} x Delta^{m-1}
 * into (p + m - 2)-simplices.
 */
function staircasePaths(p: number, m: number): [number, number][][] {
  const results: [number, number][][] = [];
  const path: [number, number][] = [[0, 0]];

  function dfs(i: number, j: number): void {
    if (i === p - 1 && j === m - 1) {
      results.push(path.slice());
      return;
    }
    if (i + 1 < p) {
      path.push([i + 1, j]);
      dfs(i + 1, j);
      path.pop();
    }
    if (j + 1 < m) {
      path.push([i, j + 1]);
      dfs(i, j + 1);
      path.pop();
    }
  }

  dfs(0, 0);
  return results;
}

/**
 * Exact N-dimensional hyperplane slicer.
 *
 * Intersects an N-D BufferGeometry with an (N-1)-D Hyperplane:
 * - If the geometry has 3-simplex cells (tetrahedra, e.g. HypercubeGeometry, SimplexGeometry,
 *   OrthoplexGeometry in N >= 3), produces a watertight triangulated surface mesh + boundary edges.
 * - If the geometry has k-simplex cells (k >= 4), produces exact (k-1)-simplex cells via
 *   staircase triangulation (allowing chained N -> N-1 -> ... -> 3 -> 2 slicing).
 * - Otherwise slices 2-faces (triangles) into cross-section line segments, or edges into points.
 */
export class HyperplaneSlicer {
  static slice(
    geometry: BufferGeometry,
    plane: Hyperplane,
    options: SliceOptions = {}
  ): BufferGeometry {
    const dim = geometry.dim;
    assertSameDimension(dim, plane.dim, 'HyperplaneSlicer.slice');

    const reduceDimension = options.reduceDimension ?? false;
    if (reduceDimension && dim < 3) {
      throw new Error('Cannot reduceDimension below 2D for renderable BufferGeometry');
    }

    const outDim = reduceDimension ? dim - 1 : dim;
    const result = new BufferGeometry(outDim);

    const posAttr = geometry.getAttribute('position');
    if (!posAttr || posAttr.count === 0) {
      return result;
    }

    // Transform vertices into slicing space (world space if worldMatrix provided)
    const count = posAttr.count;
    const worldVerts: Float64Array[] = new Array(count);
    const distances = new Float64Array(count);
    const tmp = new VectorN(dim);
    const wm = options.worldMatrix;

    for (let i = 0; i < count; i++) {
      posAttr.getVector(i, tmp);
      if (wm) wm.transformPoint(tmp, tmp);
      worldVerts[i] = Float64Array.from(tmp.components);
      distances[i] = plane.distanceToPoint(tmp);
    }

    // Optional intrinsic hyperplane frame for dimension reduction
    const origin = reduceDimension ? plane.coplanarPoint() : null;
    const basis = reduceDimension ? plane.orthonormalBasis() : null;

    // Vertex welding pool
    const invTol = 1 / (options.weldTolerance ?? 1e-5);
    const vertexMap = new Map<string, number>();
    const outPositions: number[] = [];

    const addPoint = (coordsND: Float64Array): number => {
      let coords: Float64Array;
      if (reduceDimension && origin && basis) {
        coords = new Float64Array(outDim);
        for (let b = 0; b < outDim; b++) {
          const ub = basis[b].components;
          let dot = 0;
          for (let k = 0; k < dim; k++) {
            dot += (coordsND[k] - origin.components[k]) * ub[k];
          }
          coords[b] = dot;
        }
      } else {
        coords = coordsND;
      }

      let key = '';
      for (let k = 0; k < outDim; k++) {
        key += Math.round(coords[k] * invTol) + ',';
      }
      const existing = vertexMap.get(key);
      if (existing !== undefined) return existing;

      const idx = outPositions.length / outDim;
      for (let k = 0; k < outDim; k++) {
        outPositions.push(coords[k]);
      }
      vertexMap.set(key, idx);
      return idx;
    };

    const intersectEdge = (u: number, v: number): number => {
      const du = distances[u];
      const dv = distances[v];
      const denom = du - dv;
      const t = Math.abs(denom) > 1e-14 ? Math.max(0, Math.min(1, du / denom)) : 0.5;
      const pu = worldVerts[u];
      const pv = worldVerts[v];
      const interp = new Float64Array(dim);
      for (let k = 0; k < dim; k++) {
        interp[k] = pu[k] + (pv[k] - pu[k]) * t;
      }
      return addPoint(interp);
    };

    // Path 1: Slice k-simplex cells (k >= 3)
    if (geometry.cells && geometry.cells.indices.length > 0) {
      const kDim = geometry.cells.simplexDim;
      const stride = kDim + 1;
      const cellArr = geometry.cells.indices;

      if (kDim === 3) {
        // Marching tetrahedra: exact closed triangle surface cross-section
        const outTris: number[] = [];

        for (let offset = 0; offset + 3 < cellArr.length; offset += 4) {
          const pos: number[] = [];
          const neg: number[] = [];
          for (let s = 0; s < 4; s++) {
            const vi = cellArr[offset + s];
            if (distances[vi] >= 0) pos.push(vi);
            else neg.push(vi);
          }

          if (pos.length === 0 || neg.length === 0) continue;

          if (pos.length === 1 || neg.length === 1) {
            const lone = pos.length === 1 ? pos[0] : neg[0];
            const trio = pos.length === 1 ? neg : pos;
            const i0 = intersectEdge(lone, trio[0]);
            const i1 = intersectEdge(lone, trio[1]);
            const i2 = intersectEdge(lone, trio[2]);
            if (i0 !== i1 && i1 !== i2 && i2 !== i0) {
              outTris.push(i0, i1, i2);
            }
          } else {
            // 2 positive, 2 negative -> convex quad (p00, p01, p11, p10)
            const a0 = pos[0];
            const a1 = pos[1];
            const b0 = neg[0];
            const b1 = neg[1];
            const p00 = intersectEdge(a0, b0);
            const p01 = intersectEdge(a0, b1);
            const p11 = intersectEdge(a1, b1);
            const p10 = intersectEdge(a1, b0);
            if (p00 !== p01 && p01 !== p11 && p11 !== p00) {
              outTris.push(p00, p01, p11);
            }
            if (p00 !== p11 && p11 !== p10 && p10 !== p00) {
              outTris.push(p00, p11, p10);
            }
          }
        }

        if (outPositions.length > 0) {
          result.setAttribute('position', new Float32BufferAttribute(outPositions, outDim));
          result.setIndex(outTris);
          result.computeEdgesFromFaces();
        }
      } else if (kDim >= 4) {
        // General k-simplex slicing via Freudenthal/Kuhn staircase triangulation -> (k-1)-simplices
        const outCells: number[] = [];
        const outTris: number[] = [];

        for (let offset = 0; offset + kDim < cellArr.length; offset += stride) {
          const pos: number[] = [];
          const neg: number[] = [];
          for (let s = 0; s < stride; s++) {
            const vi = cellArr[offset + s];
            if (distances[vi] >= 0) pos.push(vi);
            else neg.push(vi);
          }
          if (pos.length === 0 || neg.length === 0) continue;

          // Build grid of edge intersections [p][m]
          const grid: number[][] = pos.map((u) => neg.map((v) => intersectEdge(u, v)));
          const paths = staircasePaths(pos.length, neg.length);

          for (const path of paths) {
            const verts = path.map(([pi, mi]) => grid[pi][mi]);
            // Skip degenerate simplices
            if (new Set(verts).size < verts.length) continue;
            for (const v of verts) outCells.push(v);

            // If output cells are 3-simplices, also emit their 2-faces so the slice renders immediately
            if (kDim - 1 === 3) {
              const [a, b, c, d] = verts;
              outTris.push(a, b, c, a, b, d, a, c, d, b, c, d);
            }
          }
        }

        if (outPositions.length > 0) {
          result.setAttribute('position', new Float32BufferAttribute(outPositions, outDim));
          result.setCells(kDim - 1, outCells);
          if (outTris.length > 0) {
            result.setIndex(outTris);
            result.computeEdgesFromFaces();
          }
        }
      }
    } else if (geometry.index && geometry.index.length > 0) {
      // Path 2: Slice triangles (2-simplices) into cross-section line segments (1-simplices)
      const triArr = geometry.index;
      const outEdges: number[] = [];
      const seenEdges = new Set<string>();

      for (let i = 0; i + 2 < triArr.length; i += 3) {
        const tri = [triArr[i], triArr[i + 1], triArr[i + 2]];
        const pos: number[] = [];
        const neg: number[] = [];
        for (const vi of tri) {
          if (distances[vi] >= 0) pos.push(vi);
          else neg.push(vi);
        }
        if (pos.length === 0 || neg.length === 0) continue;

        const lone = pos.length === 1 ? pos[0] : neg[0];
        const pair = pos.length === 1 ? neg : pos;
        const a = intersectEdge(lone, pair[0]);
        const b = intersectEdge(lone, pair[1]);
        if (a === b) continue;
        const lo = a < b ? a : b;
        const hi = a < b ? b : a;
        const key = `${lo}:${hi}`;
        if (!seenEdges.has(key)) {
          seenEdges.add(key);
          outEdges.push(lo, hi);
        }
      }

      if (outPositions.length > 0) {
        result.setAttribute('position', new Float32BufferAttribute(outPositions, outDim));
        result.setEdges(outEdges);
      }
    } else if (geometry.edges && geometry.edges.length > 0) {
      // Path 3: Slice 1-skeleton edges into intersection points
      const edgeArr = geometry.edges;
      for (let i = 0; i + 1 < edgeArr.length; i += 2) {
        const u = edgeArr[i];
        const v = edgeArr[i + 1];
        if ((distances[u] >= 0) !== (distances[v] >= 0)) {
          intersectEdge(u, v);
        }
      }
      if (outPositions.length > 0) {
        result.setAttribute('position', new Float32BufferAttribute(outPositions, outDim));
      }
    }

    if (result.vertexCount > 0) {
      result.computeBoundingBox();
      result.computeBoundingSphere();
    }

    return result;
  }
}
