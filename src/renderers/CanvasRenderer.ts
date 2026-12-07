import { CameraND } from '../cameras/CameraND.js';
import { Color, ColorRepresentation } from '../math/Color.js';
import { clamp } from '../math/MathUtils.js';
import { Scene } from '../scenes/Scene.js';
import {
  RenderLine,
  RenderPoint,
  RenderTriangle,
  RendererND,
  RendererParameters,
  buildFrameRenderData,
  resolveClearColor
} from './RenderPipeline.js';

type DrawItem =
  | { kind: 'tri'; depth: number; data: RenderTriangle }
  | { kind: 'line'; depth: number; data: RenderLine }
  | { kind: 'point'; depth: number; data: RenderPoint };

function rgbCss(r: number, g: number, b: number, alpha: number): string {
  const rr = Math.round(clamp(r, 0, 1) * 255);
  const gg = Math.round(clamp(g, 0, 1) * 255);
  const bb = Math.round(clamp(b, 0, 1) * 255);
  if (alpha >= 0.999) return `rgb(${rr},${gg},${bb})`;
  return `rgba(${rr},${gg},${bb},${clamp(alpha, 0, 1).toFixed(4)})`;
}

/**
 * Lightweight, zero-dependency HTML5 Canvas 2D renderer for N-dimensional scenes.
 * Uses painter's-algorithm depth sorting (back-to-front) with crisp anti-aliased strokes,
 * gradient-cued edges, shaded triangles, and perspective-attenuated vertices.
 */
export class CanvasRenderer implements RendererND {
  readonly domElement: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;

  private width = 300;
  private height = 150;
  private pixelRatio = 1;
  private clearColor = new Color(0x0b0f17);
  private clearAlpha = 1;

  constructor(params: RendererParameters = {}) {
    this.domElement = params.canvas ?? document.createElement('canvas');
    const ctx = this.domElement.getContext('2d', { alpha: params.alpha ?? false });
    if (!ctx) {
      throw new Error('CanvasRenderer: failed to acquire 2D rendering context');
    }
    this.ctx = ctx;
    this.pixelRatio = params.pixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    this.width = this.domElement.width || 300;
    this.height = this.domElement.height || 150;
  }

  setPixelRatio(ratio: number): void {
    this.pixelRatio = Math.max(1, ratio);
    this.setSize(this.width, this.height, false);
  }

  setSize(width: number, height: number, updateStyle = true): void {
    this.width = width;
    this.height = height;
    this.domElement.width = Math.max(1, Math.floor(width * this.pixelRatio));
    this.domElement.height = Math.max(1, Math.floor(height * this.pixelRatio));
    if (updateStyle && this.domElement.style) {
      this.domElement.style.width = `${width}px`;
      this.domElement.style.height = `${height}px`;
    }
  }

  setClearColor(color: ColorRepresentation, alpha = 1): void {
    this.clearColor.set(color);
    this.clearAlpha = clamp(alpha, 0, 1);
  }

  render(scene: Scene, camera: CameraND): void {
    const ctx = this.ctx;
    const w = this.domElement.width;
    const h = this.domElement.height;
    const dpr = this.pixelRatio;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const bg = resolveClearColor(scene, this.clearColor);
    if (this.clearAlpha < 1) {
      ctx.clearRect(0, 0, w, h);
    }
    if (this.clearAlpha > 0) {
      ctx.fillStyle = bg.getStyle(this.clearAlpha);
      ctx.fillRect(0, 0, w, h);
    }

    const frame = buildFrameRenderData(scene, camera);
    const items: DrawItem[] = [];

    for (const tri of frame.triangles) {
      items.push({ kind: 'tri', depth: tri.avgZ, data: tri });
    }
    // Slight negative bias on lines & points so wireframe edges sit cleanly above coplanar faces
    for (const line of frame.lines) {
      items.push({ kind: 'line', depth: line.avgZ - 1e-4, data: line });
    }
    for (const pt of frame.points) {
      items.push({ kind: 'point', depth: pt.z - 2e-4, data: pt });
    }

    // Back-to-front painter's sort (higher ndcZ = farther from camera)
    items.sort((a, b) => b.depth - a.depth);

    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const toScreenX = (ndcX: number) => (ndcX * 0.5 + 0.5) * w;
    const toScreenY = (ndcY: number) => (-ndcY * 0.5 + 0.5) * h;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'tri') {
        const t = item.data;
        const x0 = toScreenX(t.x0);
        const y0 = toScreenY(t.y0);
        const x1 = toScreenX(t.x1);
        const y1 = toScreenY(t.y1);
        const x2 = toScreenX(t.x2);
        const y2 = toScreenY(t.y2);

        // Skip triangles completely outside viewport
        if (
          Math.max(x0, x1, x2) < -halfW ||
          Math.min(x0, x1, x2) > w + halfW ||
          Math.max(y0, y1, y2) < -halfH ||
          Math.min(y0, y1, y2) > h + halfH
        ) {
          continue;
        }

        const r = (t.r0 + t.r1 + t.r2) / 3;
        const g = (t.g0 + t.g1 + t.g2) / 3;
        const b = (t.b0 + t.b1 + t.b2) / 3;

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.closePath();
        ctx.fillStyle = rgbCss(r, g, b, t.opacity);
        ctx.fill();
      } else if (item.kind === 'line') {
        const l = item.data;
        const x0 = toScreenX(l.x0);
        const y0 = toScreenY(l.y0);
        const x1 = toScreenX(l.x1);
        const y1 = toScreenY(l.y1);

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineWidth = Math.max(0.5, l.linewidth * dpr);

        const colorDiff =
          Math.abs(l.r0 - l.r1) + Math.abs(l.g0 - l.g1) + Math.abs(l.b0 - l.b1);
        if (colorDiff > 0.04 && Math.hypot(x1 - x0, y1 - y0) > 2) {
          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, rgbCss(l.r0, l.g0, l.b0, l.opacity));
          grad.addColorStop(1, rgbCss(l.r1, l.g1, l.b1, l.opacity));
          ctx.strokeStyle = grad;
        } else {
          ctx.strokeStyle = rgbCss(
            0.5 * (l.r0 + l.r1),
            0.5 * (l.g0 + l.g1),
            0.5 * (l.b0 + l.b1),
            l.opacity
          );
        }
        ctx.stroke();
      } else {
        const p = item.data;
        const sx = toScreenX(p.x);
        const sy = toScreenY(p.y);
        const radius = Math.max(1, p.size * 0.5 * dpr);

        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fillStyle = rgbCss(p.r, p.g, p.b, p.opacity);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  dispose(): void {
    // Nothing to release for 2D canvas context
  }
}
