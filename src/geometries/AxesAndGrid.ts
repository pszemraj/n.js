import { Float32BufferAttribute } from '../core/BufferAttribute.js';
import { BufferGeometry } from '../core/BufferGeometry.js';
import { Color } from '../math/Color.js';
import { assertValidDimension } from '../math/MathUtils.js';
import { LineBasicMaterial } from '../materials/Material.js';
import { LineSegments } from '../objects/Objects.js';

const STANDARD_AXIS_COLORS = [
  0xef4444, // x: red
  0x22c55e, // y: green
  0x3b82f6, // z: blue
  0xf59e0b, // w: amber
  0x14b8a6, // v: teal
  0xf43f5e // u: rose
];

export function getAxisColor(axis: number): Color {
  if (axis < STANDARD_AXIS_COLORS.length) {
    return new Color(STANDARD_AXIS_COLORS[axis]);
  }
  return new Color().setHSL(((axis * 0.161803398875) % 1), 0.72, 0.56);
}

/**
 * Coordinate axes geometry in R^N with per-vertex colors for every axis 0..N-1.
 */
export class AxesGeometry extends BufferGeometry {
  readonly size: number;

  constructor(dim: number, size = 1.6) {
    assertValidDimension(dim, 2);
    super(dim);
    this.size = size;

    const positions = new Float32Array(dim * 2 * dim);
    const colors = new Float32Array(dim * 2 * 3);
    const edges: number[] = [];

    for (let axis = 0; axis < dim; axis++) {
      const v0 = axis * 2;
      const v1 = v0 + 1;
      positions[v1 * dim + axis] = size;

      const c = getAxisColor(axis);
      colors[v0 * 3] = c.r;
      colors[v0 * 3 + 1] = c.g;
      colors[v0 * 3 + 2] = c.b;
      colors[v1 * 3] = c.r;
      colors[v1 * 3 + 1] = c.g;
      colors[v1 * 3 + 2] = c.b;

      edges.push(v0, v1);
    }

    this.setAttribute('position', new Float32BufferAttribute(positions, dim));
    this.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.setEdges(edges);
    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}

/**
 * Colored N-dimensional coordinate axes helper (generalizing THREE.AxesHelper).
 */
export class AxesHelper extends LineSegments {
  override type = 'AxesHelper';

  constructor(dim: number, size = 1.6) {
    const geom = new AxesGeometry(dim, size);
    const mat = new LineBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      linewidth: 2,
      opacity: 0.85,
      transparent: true
    });
    super(geom, mat);
  }
}

/**
 * 2D reference grid embedded in any chosen (axisA, axisB) coordinate plane of R^N.
 */
export class GridGeometry extends BufferGeometry {
  constructor(dim: number, size = 4, divisions = 8, axisA = 0, axisB = dim >= 3 ? 2 : 1) {
    assertValidDimension(dim, 2);
    super(dim);

    const half = size * 0.5;
    const step = size / divisions;
    const lineCount = (divisions + 1) * 2;
    const positions = new Float32Array(lineCount * 2 * dim);
    const edges: number[] = [];

    let v = 0;
    for (let i = 0; i <= divisions; i++) {
      const k = -half + i * step;

      // Line parallel to axisA
      positions[v * dim + axisA] = -half;
      positions[v * dim + axisB] = k;
      positions[(v + 1) * dim + axisA] = half;
      positions[(v + 1) * dim + axisB] = k;
      edges.push(v, v + 1);
      v += 2;

      // Line parallel to axisB
      positions[v * dim + axisA] = k;
      positions[v * dim + axisB] = -half;
      positions[(v + 1) * dim + axisA] = k;
      positions[(v + 1) * dim + axisB] = half;
      edges.push(v, v + 1);
      v += 2;
    }

    this.setAttribute('position', new Float32BufferAttribute(positions, dim));
    this.setEdges(edges);
    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}
