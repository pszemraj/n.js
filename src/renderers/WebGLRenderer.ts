import { CameraND } from '../cameras/CameraND.js';
import { Color, ColorRepresentation } from '../math/Color.js';
import { clamp } from '../math/MathUtils.js';
import { Scene } from '../scenes/Scene.js';
import {
  RendererND,
  RendererParameters,
  buildFrameRenderData,
  resolveClearColor
} from './RenderPipeline.js';

const BASIC_VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_color;
out vec4 v_color;
void main() {
  gl_Position = vec4(a_position, 1.0);
  v_color = a_color;
}
`;

const BASIC_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 outColor;
void main() {
  outColor = v_color;
}
`;

const POINT_VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_color;
layout(location = 2) in float a_size;
out vec4 v_color;
void main() {
  gl_Position = vec4(a_position, 1.0);
  gl_PointSize = a_size;
  v_color = a_color;
}
`;

const POINT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float alpha = v_color.a * smoothstep(1.0, 0.72, r2);
  outColor = vec4(v_color.rgb, alpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGLRenderer: failed to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'unknown error';
    gl.deleteShader(shader);
    throw new Error(`WebGLRenderer shader compile error: ${info}`);
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGLRenderer: failed to create program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) ?? 'unknown error';
    gl.deleteProgram(prog);
    throw new Error(`WebGLRenderer program link error: ${info}`);
  }
  return prog;
}

/**
 * Hardware-accelerated WebGL2 renderer for N-dimensional scenes (generalizing THREE.WebGLRenderer).
 *
 * Features:
 * - GPU depth testing with proper opaque -> back-to-front transparent pass ordering
 * - Polygon offset on shaded faces to eliminate z-fighting with overlaid wireframes
 * - Smooth anti-aliased round point sprites with perspective size attenuation
 * - HiDPI / devicePixelRatio support
 */
export class WebGLRenderer implements RendererND {
  readonly domElement: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;

  private width = 300;
  private height = 150;
  private pixelRatio = 1;
  private clearColor = new Color(0x0b0f17);
  private clearAlpha = 1;

  private readonly basicProgram: WebGLProgram;
  private readonly pointProgram: WebGLProgram;
  private readonly basicVao: WebGLVertexArrayObject;
  private readonly pointVao: WebGLVertexArrayObject;
  private readonly basicVbo: WebGLBuffer;
  private readonly pointVbo: WebGLBuffer;

  constructor(params: RendererParameters = {}) {
    this.domElement = params.canvas ?? document.createElement('canvas');
    const gl = this.domElement.getContext('webgl2', {
      antialias: params.antialias ?? true,
      alpha: params.alpha ?? false,
      depth: true,
      premultipliedAlpha: false
    });
    if (!gl) {
      throw new Error('WebGLRenderer: WebGL2 is not available in this environment');
    }
    this.gl = gl;
    this.pixelRatio = params.pixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    this.width = this.domElement.width || 300;
    this.height = this.domElement.height || 150;

    this.basicProgram = linkProgram(gl, BASIC_VERTEX_SHADER, BASIC_FRAGMENT_SHADER);
    this.pointProgram = linkProgram(gl, POINT_VERTEX_SHADER, POINT_FRAGMENT_SHADER);

    const basicVao = gl.createVertexArray();
    const pointVao = gl.createVertexArray();
    const basicVbo = gl.createBuffer();
    const pointVbo = gl.createBuffer();
    if (!basicVao || !pointVao || !basicVbo || !pointVbo) {
      throw new Error('WebGLRenderer: failed to allocate VAO/VBO resources');
    }
    this.basicVao = basicVao;
    this.pointVao = pointVao;
    this.basicVbo = basicVbo;
    this.pointVbo = pointVbo;

    // Basic VAO layout: [x, y, z, r, g, b, a] = 7 floats (28 bytes)
    gl.bindVertexArray(this.basicVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.basicVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 7 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 7 * 4, 3 * 4);

    // Point VAO layout: [x, y, z, r, g, b, a, size] = 8 floats (32 bytes)
    gl.bindVertexArray(this.pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 8 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 8 * 4, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 8 * 4, 7 * 4);

    gl.bindVertexArray(null);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  setPixelRatio(ratio: number): void {
    this.pixelRatio = Math.max(1, ratio);
    this.setSize(this.width, this.height, false);
  }

  setSize(width: number, height: number, updateStyle = true): void {
    this.width = width;
    this.height = height;
    const pw = Math.max(1, Math.floor(width * this.pixelRatio));
    const ph = Math.max(1, Math.floor(height * this.pixelRatio));
    this.domElement.width = pw;
    this.domElement.height = ph;
    this.gl.viewport(0, 0, pw, ph);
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
    const gl = this.gl;
    gl.viewport(0, 0, this.domElement.width, this.domElement.height);

    const bg = resolveClearColor(scene, this.clearColor);
    gl.clearColor(bg.r, bg.g, bg.b, this.clearAlpha);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const frame = buildFrameRenderData(scene, camera);

    // Split triangles into opaque and transparent passes
    const opaqueTris = frame.triangles.filter((t) => !t.transparent);
    const transTris = frame.triangles.filter((t) => t.transparent);
    transTris.sort((a, b) => b.avgZ - a.avgZ);

    gl.useProgram(this.basicProgram);
    gl.bindVertexArray(this.basicVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.basicVbo);

    // 1. Opaque triangles (with polygon offset so wireframes don't z-fight)
    if (opaqueTris.length > 0) {
      const buf = new Float32Array(opaqueTris.length * 3 * 7);
      let o = 0;
      for (const t of opaqueTris) {
        buf[o++] = t.x0; buf[o++] = t.y0; buf[o++] = t.z0;
        buf[o++] = t.r0; buf[o++] = t.g0; buf[o++] = t.b0; buf[o++] = t.opacity;
        buf[o++] = t.x1; buf[o++] = t.y1; buf[o++] = t.z1;
        buf[o++] = t.r1; buf[o++] = t.g1; buf[o++] = t.b1; buf[o++] = t.opacity;
        buf[o++] = t.x2; buf[o++] = t.y2; buf[o++] = t.z2;
        buf[o++] = t.r2; buf[o++] = t.g2; buf[o++] = t.b2; buf[o++] = t.opacity;
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, opaqueTris.length * 3);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // 2. Transparent triangles (sorted back-to-front, depth write disabled)
    if (transTris.length > 0) {
      const buf = new Float32Array(transTris.length * 3 * 7);
      let o = 0;
      for (const t of transTris) {
        buf[o++] = t.x0; buf[o++] = t.y0; buf[o++] = t.z0;
        buf[o++] = t.r0; buf[o++] = t.g0; buf[o++] = t.b0; buf[o++] = t.opacity;
        buf[o++] = t.x1; buf[o++] = t.y1; buf[o++] = t.z1;
        buf[o++] = t.r1; buf[o++] = t.g1; buf[o++] = t.b1; buf[o++] = t.opacity;
        buf[o++] = t.x2; buf[o++] = t.y2; buf[o++] = t.z2;
        buf[o++] = t.r2; buf[o++] = t.g2; buf[o++] = t.b2; buf[o++] = t.opacity;
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, transTris.length * 3);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthMask(true);
    }

    // 3. Line segments (edges)
    if (frame.lines.length > 0) {
      const sortedLines = [...frame.lines].sort((a, b) => b.avgZ - a.avgZ);
      const buf = new Float32Array(sortedLines.length * 2 * 7);
      let o = 0;
      for (const l of sortedLines) {
        buf[o++] = l.x0; buf[o++] = l.y0; buf[o++] = l.z0;
        buf[o++] = l.r0; buf[o++] = l.g0; buf[o++] = l.b0; buf[o++] = l.opacity;
        buf[o++] = l.x1; buf[o++] = l.y1; buf[o++] = l.z1;
        buf[o++] = l.r1; buf[o++] = l.g1; buf[o++] = l.b1; buf[o++] = l.opacity;
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, sortedLines.length * 2);
      gl.depthMask(true);
    }

    // 4. Points (anti-aliased round sprites)
    if (frame.points.length > 0) {
      const sortedPts = [...frame.points].sort((a, b) => b.z - a.z);
      const buf = new Float32Array(sortedPts.length * 8);
      const dpr = this.pixelRatio;
      let o = 0;
      for (const p of sortedPts) {
        buf[o++] = p.x;
        buf[o++] = p.y;
        buf[o++] = p.z - 1e-4;
        buf[o++] = p.r;
        buf[o++] = p.g;
        buf[o++] = p.b;
        buf[o++] = p.opacity;
        buf[o++] = p.size * dpr;
      }
      gl.useProgram(this.pointProgram);
      gl.bindVertexArray(this.pointVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVbo);
      gl.depthMask(false);
      gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, sortedPts.length);
      gl.depthMask(true);
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.basicVbo);
    gl.deleteBuffer(this.pointVbo);
    gl.deleteVertexArray(this.basicVao);
    gl.deleteVertexArray(this.pointVao);
    gl.deleteProgram(this.basicProgram);
    gl.deleteProgram(this.pointProgram);
  }
}
