import { clamp, lerp } from './MathUtils.js';

export type ColorRepresentation = Color | number | string | [number, number, number];

export class Color {
  r: number;
  g: number;
  b: number;

  constructor(r?: ColorRepresentation, g?: number, b?: number) {
    this.r = 1;
    this.g = 1;
    this.b = 1;

    if (g !== undefined && b !== undefined && typeof r === 'number') {
      this.setRGB(r, g, b);
    } else if (r !== undefined) {
      this.set(r);
    }
  }

  set(value: ColorRepresentation): this {
    if (value instanceof Color) {
      this.copy(value);
    } else if (typeof value === 'number') {
      this.setHex(value);
    } else if (typeof value === 'string') {
      this.setStyle(value);
    } else if (Array.isArray(value)) {
      this.setRGB(value[0] ?? 1, value[1] ?? 1, value[2] ?? 1);
    }
    return this;
  }

  setHex(hex: number): this {
    const h = Math.floor(hex);
    this.r = ((h >> 16) & 255) / 255;
    this.g = ((h >> 8) & 255) / 255;
    this.b = (h & 255) / 255;
    return this;
  }

  setRGB(r: number, g: number, b: number): this {
    this.r = r;
    this.g = g;
    this.b = b;
    return this;
  }

  setHSL(h: number, s: number, l: number): this {
    const hue = ((h % 1) + 1) % 1;
    const sat = clamp(s, 0, 1);
    const lig = clamp(l, 0, 1);

    if (sat === 0) {
      this.r = this.g = this.b = lig;
      return this;
    }

    const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
    const p = 2 * lig - q;
    const hue2rgb = (t: number) => {
      let u = t;
      if (u < 0) u += 1;
      if (u > 1) u -= 1;
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * 6 * (2 / 3 - u);
      return p;
    };

    this.r = hue2rgb(hue + 1 / 3);
    this.g = hue2rgb(hue);
    this.b = hue2rgb(hue - 1 / 3);
    return this;
  }

  setStyle(style: string): this {
    const s = style.trim();
    if (s.startsWith('#')) {
      const hex = s.slice(1);
      if (hex.length === 3) {
        this.r = parseInt(hex[0] + hex[0], 16) / 255;
        this.g = parseInt(hex[1] + hex[1], 16) / 255;
        this.b = parseInt(hex[2] + hex[2], 16) / 255;
        return this;
      }
      if (hex.length === 6) {
        return this.setHex(parseInt(hex, 16));
      }
    }
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (rgbMatch) {
      this.r = Number(rgbMatch[1]) / 255;
      this.g = Number(rgbMatch[2]) / 255;
      this.b = Number(rgbMatch[3]) / 255;
      return this;
    }
    throw new Error(`Unsupported color style: "${style}"`);
  }

  copy(color: Color): this {
    this.r = color.r;
    this.g = color.g;
    this.b = color.b;
    return this;
  }

  clone(): Color {
    return new Color(this.r, this.g, this.b);
  }

  add(color: Color): this {
    this.r += color.r;
    this.g += color.g;
    this.b += color.b;
    return this;
  }

  multiply(color: Color): this {
    this.r *= color.r;
    this.g *= color.g;
    this.b *= color.b;
    return this;
  }

  multiplyScalar(s: number): this {
    this.r *= s;
    this.g *= s;
    this.b *= s;
    return this;
  }

  lerp(color: Color, alpha: number): this {
    this.r = lerp(this.r, color.r, alpha);
    this.g = lerp(this.g, color.g, alpha);
    this.b = lerp(this.b, color.b, alpha);
    return this;
  }

  lerpColors(a: Color, b: Color, alpha: number): this {
    this.r = lerp(a.r, b.r, alpha);
    this.g = lerp(a.g, b.g, alpha);
    this.b = lerp(a.b, b.b, alpha);
    return this;
  }

  getHex(): number {
    const r = Math.round(clamp(this.r, 0, 1) * 255);
    const g = Math.round(clamp(this.g, 0, 1) * 255);
    const b = Math.round(clamp(this.b, 0, 1) * 255);
    return (r << 16) | (g << 8) | b;
  }

  getHexString(): string {
    return `#${this.getHex().toString(16).padStart(6, '0')}`;
  }

  getStyle(alpha?: number): string {
    const r = Math.round(clamp(this.r, 0, 1) * 255);
    const g = Math.round(clamp(this.g, 0, 1) * 255);
    const b = Math.round(clamp(this.b, 0, 1) * 255);
    if (alpha !== undefined && alpha < 1) {
      return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(4)})`;
    }
    return `rgb(${r},${g},${b})`;
  }

  toArray(target: number[] = [], offset = 0): number[] {
    target[offset] = this.r;
    target[offset + 1] = this.g;
    target[offset + 2] = this.b;
    return target;
  }

  equals(c: Color, eps = 1e-6): boolean {
    return (
      Math.abs(this.r - c.r) <= eps &&
      Math.abs(this.g - c.g) <= eps &&
      Math.abs(this.b - c.b) <= eps
    );
  }
}
