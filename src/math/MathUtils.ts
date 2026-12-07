export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const EPSILON = 1e-10;

const STANDARD_AXIS_NAMES = ['x', 'y', 'z', 'w', 'v', 'u'] as const;

let nextId = 1;

export function generateId(): number {
  return nextId++;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const s4 = () =>
    Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .substring(1);
  return `${s4()}${s4()}-${s4()}-4${s4().slice(1)}-${((8 + Math.floor(Math.random() * 4))
    .toString(16))}${s4().slice(1)}-${s4()}${s4()}${s4()}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inverseLerp(a: number, b: number, value: number): number {
  if (Math.abs(b - a) < EPSILON) return 0;
  return (value - a) / (b - a);
}

export function smoothstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

export function degToRad(degrees: number): number {
  return degrees * DEG2RAD;
}

export function radToDeg(radians: number): number {
  return radians * RAD2DEG;
}

export function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const m = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= m; i++) {
    result = (result * (n - m + i)) / i;
  }
  return Math.round(result);
}

/**
 * Returns all C(dim, 2) ordered coordinate rotation planes [i, j] with 0 <= i < j < dim.
 */
export function planePairs(dim: number): [number, number][] {
  assertValidDimension(dim);
  const pairs: [number, number][] = [];
  for (let i = 0; i < dim; i++) {
    for (let j = i + 1; j < dim; j++) {
      pairs.push([i, j]);
    }
  }
  return pairs;
}

/**
 * Canonical axis name: x, y, z, w, v, u, x6, x7, ...
 */
export function axisName(index: number): string {
  if (index >= 0 && index < STANDARD_AXIS_NAMES.length) {
    return STANDARD_AXIS_NAMES[index];
  }
  return `x${index}`;
}

/**
 * Canonical plane label for coordinate plane (i, j), e.g. "XY", "XW", "ZW".
 */
export function planeName(i: number, j: number): string {
  return `${axisName(i).toUpperCase()}${axisName(j).toUpperCase()}`;
}

export function assertValidDimension(dim: number, minDim = 1): void {
  if (!Number.isInteger(dim) || dim < minDim) {
    throw new RangeError(`Expected integer dimension >= ${minDim}, got ${dim}`);
  }
}

export function assertSameDimension(a: number, b: number, context = 'operation'): void {
  if (a !== b) {
    throw new Error(`Dimension mismatch in ${context}: expected ${a}D, got ${b}D`);
  }
}
