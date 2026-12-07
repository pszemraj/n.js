import { CameraND, ProjectedPoint } from '../cameras/CameraND.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { ObjectND } from '../core/ObjectND.js';
import { AmbientLight, DirectionalLight } from '../lights/Light.js';
import {
  LineBasicMaterial,
  Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PointsMaterial
} from '../materials/Material.js';
import { Color, ColorRepresentation } from '../math/Color.js';
import { EPSILON, clamp } from '../math/MathUtils.js';
import { VectorN } from '../math/VectorN.js';
import { LineSegments, Mesh, Points } from '../objects/Objects.js';
import { Scene } from '../scenes/Scene.js';

export interface RendererParameters {
  canvas?: HTMLCanvasElement;
  antialias?: boolean;
  alpha?: boolean;
  pixelRatio?: number;
}

export interface RendererND {
  readonly domElement: HTMLCanvasElement;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setPixelRatio(ratio: number): void;
  setClearColor(color: ColorRepresentation, alpha?: number): void;
  render(scene: Scene, camera: CameraND): void;
  dispose(): void;
}

export interface RenderTriangle {
  x0: number; y0: number; z0: number; r0: number; g0: number; b0: number;
  x1: number; y1: number; z1: number; r1: number; g1: number; b1: number;
  x2: number; y2: number; z2: number; r2: number; g2: number; b2: number;
  opacity: number;
  transparent: boolean;
  depthTest: boolean;
  depthWrite: boolean;
  avgZ: number;
}

export interface RenderLine {
  x0: number; y0: number; z0: number; r0: number; g0: number; b0: number;
  x1: number; y1: number; z1: number; r1: number; g1: number; b1: number;
  opacity: number;
  linewidth: number;
  transparent: boolean;
  depthTest: boolean;
  avgZ: number;
}

export interface RenderPoint {
  x: number; y: number; z: number;
  r: number; g: number; b: number;
  opacity: number;
  size: number;
  transparent: boolean;
  depthTest: boolean;
}

export interface FrameRenderData {
  triangles: RenderTriangle[];
  lines: RenderLine[];
  points: RenderPoint[];
}

interface LightState {
  ambientR: number;
  ambientG: number;
  ambientB: number;
  directionals: { dir: Float64Array; r: number; g: number; b: number }[];
}

interface ProjectedMeshCache {
  worldPositions: Float64Array;
  worldNormals: Float64Array | null;
  projected: ProjectedPoint[];
}

function collectLights(scene: Scene): LightState {
  let ambientR = 0;
  let ambientG = 0;
  let ambientB = 0;
  const directionals: { dir: Float64Array; r: number; g: number; b: number }[] = [];
  const tmpPos = new VectorN(scene.dim);

  scene.traverseVisible((obj: ObjectND) => {
    if ((obj as AmbientLight).isAmbientLight) {
      const l = obj as AmbientLight;
      ambientR += l.color.r * l.intensity;
      ambientG += l.color.g * l.intensity;
      ambientB += l.color.b * l.intensity;
    } else if ((obj as DirectionalLight).isDirectionalLight) {
      const l = obj as DirectionalLight;
      l.getWorldPosition(tmpPos);
      if (tmpPos.lengthSq() <= EPSILON) {
        tmpPos.setScalar(1);
      }
      tmpPos.normalize();
      directionals.push({
        dir: Float64Array.from(tmpPos.components),
        r: l.color.r * l.intensity,
        g: l.color.g * l.intensity,
        b: l.color.b * l.intensity
      });
    }
  });

  // Provide sensible default lighting when a scene uses MeshLambertMaterial without explicit lights
  if (ambientR === 0 && ambientG === 0 && ambientB === 0 && directionals.length === 0) {
    ambientR = ambientG = ambientB = 0.38;
    const defaultDir = new Float64Array(scene.dim).fill(1 / Math.sqrt(scene.dim));
    directionals.push({ dir: defaultDir, r: 0.78, g: 0.78, b: 0.78 });
  }

  return { ambientR, ambientG, ambientB, directionals };
}

function projectGeometry(
  geometry: BufferGeometry,
  object: ObjectND,
  camera: CameraND
): ProjectedMeshCache | null {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const dim = geometry.dim;
  const count = posAttr.count;
  const worldPositions = new Float64Array(count * dim);
  const projected: ProjectedPoint[] = new Array(count);

  const localV = new VectorN(dim);
  const worldV = new VectorN(dim);
  const wm = object.matrixWorld;

  for (let i = 0; i < count; i++) {
    posAttr.getVector(i, localV);
    wm.transformPoint(localV, worldV);
    const offset = i * dim;
    for (let k = 0; k < dim; k++) {
      worldPositions[offset + k] = worldV.components[k];
    }
    projected[i] = camera.projectWorldPoint(worldV);
  }

  let worldNormals: Float64Array | null = null;
  const normAttr = geometry.getAttribute('normal');
  if (normAttr && normAttr.itemSize === dim && normAttr.count === count) {
    worldNormals = new Float64Array(count * dim);
    const lin = wm.extractLinear(dim);
    // Use inverse-transpose for non-uniform scale correctness
    const invT = lin.clone().invert().transpose();
    const nVec = new VectorN(dim);
    for (let i = 0; i < count; i++) {
      normAttr.getVector(i, nVec);
      invT.transformDirection(nVec, nVec).normalize();
      const offset = i * dim;
      for (let k = 0; k < dim; k++) {
        worldNormals[offset + k] = nVec.components[k];
      }
    }
  }

  return { worldPositions, worldNormals, projected };
}

function evalVertexBaseColor(
  material: Material,
  geometry: BufferGeometry,
  vertexIndex: number,
  higherDepth: number,
  out: [number, number, number]
): void {
  let r = material.color.r;
  let g = material.color.g;
  let b = material.color.b;

  if (material.vertexColors) {
    const colAttr = geometry.getAttribute('color');
    if (colAttr && colAttr.itemSize >= 3 && vertexIndex < colAttr.count) {
      r *= colAttr.getComponent(vertexIndex, 0);
      g *= colAttr.getComponent(vertexIndex, 1);
      b *= colAttr.getComponent(vertexIndex, 2);
    }
  }

  if (material.depthCueing) {
    const range = Math.max(material.depthCueRange, 1e-4);
    const t = clamp(0.5 + 0.5 * (higherDepth / range), 0, 1);
    const cueR = material.depthFarColor.r + (material.depthNearColor.r - material.depthFarColor.r) * t;
    const cueG = material.depthFarColor.g + (material.depthNearColor.g - material.depthFarColor.g) * t;
    const cueB = material.depthFarColor.b + (material.depthNearColor.b - material.depthFarColor.b) * t;
    const s = clamp(material.depthCueStrength, 0, 1);
    r = r * (1 - s) + cueR * s;
    g = g * (1 - s) + cueG * s;
    b = b * (1 - s) + cueB * s;
  }

  out[0] = r;
  out[1] = g;
  out[2] = b;
}

/**
 * Evaluates true N-dimensional Lambertian diffuse shading for a triangle (i0, i1, i2) in R^N.
 *
 * - If explicit N-D normals exist, averages them and computes two-sided diffuse |N · L|.
 * - Otherwise constructs an orthonormal basis {u1, u2} of the triangle's 2D tangent plane in R^N
 *   and computes ||L_perp|| = sqrt(max(0, 1 - (L·u1)^2 - (L·u2)^2)), which equals |N · L| in 3D
 *   and is coordinate-free and SO(N)-invariant in every dimension N >= 3.
 */
function evalTriangleLighting(
  material: MeshLambertMaterial,
  cache: ProjectedMeshCache,
  dim: number,
  i0: number,
  i1: number,
  i2: number,
  lights: LightState,
  outRgb: [number, number, number]
): void {
  let lr = lights.ambientR;
  let lg = lights.ambientG;
  let lb = lights.ambientB;

  if (material.shadingMode === 'projected3d' || dim === 2) {
    if (dim === 2) {
      // 2D flat shading: uniform illumination from lights
      for (const dl of lights.directionals) {
        lr += dl.r * 0.7;
        lg += dl.g * 0.7;
        lb += dl.b * 0.7;
      }
    } else {
      const p0 = cache.projected[i0];
      const p1 = cache.projected[i1];
      const p2 = cache.projected[i2];
      const e1x = p1.p3x - p0.p3x;
      const e1y = p1.p3y - p0.p3y;
      const e1z = p1.p3z - p0.p3z;
      const e2x = p2.p3x - p0.p3x;
      const e2y = p2.p3y - p0.p3y;
      const e2z = p2.p3z - p0.p3z;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz);
      if (len > EPSILON) {
        nx /= len;
        ny /= len;
        nz /= len;
        for (const dl of lights.directionals) {
          const lx = dl.dir[0] ?? 0;
          const ly = dl.dir[1] ?? 0;
          const lz = dl.dir[2] ?? 0;
          const lLen = Math.hypot(lx, ly, lz);
          const diff = lLen > EPSILON ? Math.abs((nx * lx + ny * ly + nz * lz) / lLen) : 0.5;
          lr += dl.r * diff;
          lg += dl.g * diff;
          lb += dl.b * diff;
        }
      }
    }
    outRgb[0] = clamp(lr, 0, 1.5);
    outRgb[1] = clamp(lg, 0, 1.5);
    outRgb[2] = clamp(lb, 0, 1.5);
    return;
  }

  // True N-D shading
  if (cache.worldNormals) {
    const wn = cache.worldNormals;
    const o0 = i0 * dim;
    const o1 = i1 * dim;
    const o2 = i2 * dim;
    const avgN = new Float64Array(dim);
    let lenSq = 0;
    for (let k = 0; k < dim; k++) {
      const v = wn[o0 + k] + wn[o1 + k] + wn[o2 + k];
      avgN[k] = v;
      lenSq += v * v;
    }
    const len = Math.sqrt(lenSq);
    if (len > EPSILON) {
      const invLen = 1 / len;
      for (let k = 0; k < dim; k++) avgN[k] *= invLen;
      for (const dl of lights.directionals) {
        let dot = 0;
        for (let k = 0; k < dim; k++) dot += avgN[k] * dl.dir[k];
        // Blend half-Lambert + two-sided diffuse for crisp legibility on higher-D shells
        const diff = 0.25 + 0.75 * Math.abs(dot);
        lr += dl.r * diff;
        lg += dl.g * diff;
        lb += dl.b * diff;
      }
    }
  } else {
    // Tangent-plane orthogonal projection in R^N: ||L_perp|| = sqrt(1 - (L·u1)^2 - (L·u2)^2)
    const wp = cache.worldPositions;
    const o0 = i0 * dim;
    const o1 = i1 * dim;
    const o2 = i2 * dim;

    const u1 = new Float64Array(dim);
    const u2 = new Float64Array(dim);
    let len1Sq = 0;
    for (let k = 0; k < dim; k++) {
      const d1 = wp[o1 + k] - wp[o0 + k];
      u1[k] = d1;
      len1Sq += d1 * d1;
      u2[k] = wp[o2 + k] - wp[o0 + k];
    }

    const len1 = Math.sqrt(len1Sq);
    if (len1 > EPSILON) {
      const inv1 = 1 / len1;
      let dot12 = 0;
      for (let k = 0; k < dim; k++) {
        u1[k] *= inv1;
        dot12 += u2[k] * u1[k];
      }
      let len2Sq = 0;
      for (let k = 0; k < dim; k++) {
        u2[k] -= dot12 * u1[k];
        len2Sq += u2[k] * u2[k];
      }
      const len2 = Math.sqrt(len2Sq);
      if (len2 > EPSILON) {
        const inv2 = 1 / len2;
        for (let k = 0; k < dim; k++) u2[k] *= inv2;

        for (const dl of lights.directionals) {
          let p1 = 0;
          let p2 = 0;
          for (let k = 0; k < dim; k++) {
            p1 += dl.dir[k] * u1[k];
            p2 += dl.dir[k] * u2[k];
          }
          const perp = Math.sqrt(Math.max(0, 1 - p1 * p1 - p2 * p2));
          lr += dl.r * perp;
          lg += dl.g * perp;
          lb += dl.b * perp;
        }
      }
    }
  }

  outRgb[0] = clamp(lr, 0, 1.5);
  outRgb[1] = clamp(lg, 0, 1.5);
  outRgb[2] = clamp(lb, 0, 1.5);
}

/**
 * Shared N-D -> 2D projection, lighting, and depth-cueing extraction pipeline used by
 * both WebGLRenderer and CanvasRenderer so visual output is consistent across backends.
 */
export function buildFrameRenderData(scene: Scene, camera: CameraND): FrameRenderData {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();

  const lights = collectLights(scene);
  const triangles: RenderTriangle[] = [];
  const lines: RenderLine[] = [];
  const points: RenderPoint[] = [];

  const c0: [number, number, number] = [0, 0, 0];
  const c1: [number, number, number] = [0, 0, 0];
  const c2: [number, number, number] = [0, 0, 0];
  const lightRgb: [number, number, number] = [1, 1, 1];

  scene.traverseVisible((obj: ObjectND) => {
    if ((obj as Mesh).isMesh) {
      const mesh = obj as Mesh;
      const mat = mesh.material;
      if (!mat.visible) return;
      const geom = mesh.geometry;
      const cache = projectGeometry(geom, mesh, camera);
      if (!cache) return;

      const isWireframe =
        ((mat as MeshBasicMaterial).wireframe ?? false) ||
        ((mat as MeshLambertMaterial).wireframe ?? false);

      if (isWireframe) {
        const edgeList = geom.edges ?? (() => {
          geom.computeEdgesFromFaces();
          return geom.edges;
        })();
        if (edgeList) {
          for (let i = 0; i + 1 < edgeList.length; i += 2) {
            const a = edgeList[i];
            const b = edgeList[i + 1];
            const pa = cache.projected[a];
            const pb = cache.projected[b];
            if (pa.clipped || pb.clipped) continue;
            evalVertexBaseColor(mat, geom, a, pa.higherDepth, c0);
            evalVertexBaseColor(mat, geom, b, pb.higherDepth, c1);
            lines.push({
              x0: pa.ndcX, y0: pa.ndcY, z0: pa.ndcZ, r0: c0[0], g0: c0[1], b0: c0[2],
              x1: pb.ndcX, y1: pb.ndcY, z1: pb.ndcZ, r1: c1[0], g1: c1[1], b1: c1[2],
              opacity: mat.opacity,
              linewidth: 1.5,
              transparent: mat.transparent || mat.opacity < 1,
              depthTest: mat.depthTest,
              avgZ: 0.5 * (pa.ndcZ + pb.ndcZ)
            });
          }
        }
        return;
      }

      const idx = geom.index;
      if (!idx) return;
      const isLambert = (mat as MeshLambertMaterial).isMeshLambertMaterial === true;

      for (let i = 0; i + 2 < idx.length; i += 3) {
        const i0 = idx[i];
        const i1 = idx[i + 1];
        const i2 = idx[i + 2];
        const p0 = cache.projected[i0];
        const p1 = cache.projected[i1];
        const p2 = cache.projected[i2];
        if (p0.clipped || p1.clipped || p2.clipped) continue;

        evalVertexBaseColor(mat, geom, i0, p0.higherDepth, c0);
        evalVertexBaseColor(mat, geom, i1, p1.higherDepth, c1);
        evalVertexBaseColor(mat, geom, i2, p2.higherDepth, c2);

        if (isLambert) {
          evalTriangleLighting(
            mat as MeshLambertMaterial,
            cache,
            geom.dim,
            i0,
            i1,
            i2,
            lights,
            lightRgb
          );
          c0[0] = clamp(c0[0] * lightRgb[0], 0, 1);
          c0[1] = clamp(c0[1] * lightRgb[1], 0, 1);
          c0[2] = clamp(c0[2] * lightRgb[2], 0, 1);
          c1[0] = clamp(c1[0] * lightRgb[0], 0, 1);
          c1[1] = clamp(c1[1] * lightRgb[1], 0, 1);
          c1[2] = clamp(c1[2] * lightRgb[2], 0, 1);
          c2[0] = clamp(c2[0] * lightRgb[0], 0, 1);
          c2[1] = clamp(c2[1] * lightRgb[1], 0, 1);
          c2[2] = clamp(c2[2] * lightRgb[2], 0, 1);
        }

        triangles.push({
          x0: p0.ndcX, y0: p0.ndcY, z0: p0.ndcZ, r0: c0[0], g0: c0[1], b0: c0[2],
          x1: p1.ndcX, y1: p1.ndcY, z1: p1.ndcZ, r1: c1[0], g1: c1[1], b1: c1[2],
          x2: p2.ndcX, y2: p2.ndcY, z2: p2.ndcZ, r2: c2[0], g2: c2[1], b2: c2[2],
          opacity: mat.opacity,
          transparent: mat.transparent || mat.opacity < 1,
          depthTest: mat.depthTest,
          depthWrite: mat.depthWrite,
          avgZ: (p0.ndcZ + p1.ndcZ + p2.ndcZ) / 3
        });
      }
    } else if ((obj as LineSegments).isLineSegments) {
      const lineObj = obj as LineSegments;
      const mat = lineObj.material as LineBasicMaterial;
      if (!mat.visible) return;
      const geom = lineObj.geometry;
      const edgeList = geom.edges ?? (() => {
        geom.computeEdgesFromFaces();
        return geom.edges;
      })();
      if (!edgeList || edgeList.length === 0) return;

      const cache = projectGeometry(geom, lineObj, camera);
      if (!cache) return;

      for (let i = 0; i + 1 < edgeList.length; i += 2) {
        const a = edgeList[i];
        const b = edgeList[i + 1];
        const pa = cache.projected[a];
        const pb = cache.projected[b];
        if (pa.clipped || pb.clipped) continue;

        evalVertexBaseColor(mat, geom, a, pa.higherDepth, c0);
        evalVertexBaseColor(mat, geom, b, pb.higherDepth, c1);

        lines.push({
          x0: pa.ndcX, y0: pa.ndcY, z0: pa.ndcZ, r0: c0[0], g0: c0[1], b0: c0[2],
          x1: pb.ndcX, y1: pb.ndcY, z1: pb.ndcZ, r1: c1[0], g1: c1[1], b1: c1[2],
          opacity: mat.opacity,
          linewidth: mat.linewidth,
          transparent: mat.transparent || mat.opacity < 1,
          depthTest: mat.depthTest,
          avgZ: 0.5 * (pa.ndcZ + pb.ndcZ)
        });
      }
    } else if ((obj as Points).isPoints) {
      const ptsObj = obj as Points;
      const mat = ptsObj.material as PointsMaterial;
      if (!mat.visible) return;
      const geom = ptsObj.geometry;
      const cache = projectGeometry(geom, ptsObj, camera);
      if (!cache) return;

      for (let i = 0; i < cache.projected.length; i++) {
        const p = cache.projected[i];
        if (p.clipped) continue;
        evalVertexBaseColor(mat, geom, i, p.higherDepth, c0);
        const size = mat.sizeAttenuation
          ? clamp(mat.size * clamp(p.scale * 1.4, 0.45, 2.2), 1.5, 24)
          : mat.size;
        points.push({
          x: p.ndcX,
          y: p.ndcY,
          z: p.ndcZ,
          r: c0[0],
          g: c0[1],
          b: c0[2],
          opacity: mat.opacity,
          size,
          transparent: mat.transparent || mat.opacity < 1,
          depthTest: mat.depthTest
        });
      }
    }
  });

  return { triangles, lines, points };
}

export function resolveClearColor(scene: Scene, clearColor: Color): Color {
  return scene.background ?? clearColor;
}
