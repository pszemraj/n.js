import { ObjectND } from '../core/ObjectND.js';
import { Color, ColorRepresentation } from '../math/Color.js';

export class Light extends ObjectND {
  override type = 'Light';
  color: Color;
  intensity: number;
  readonly isLight = true;

  constructor(dim: number, color: ColorRepresentation = 0xffffff, intensity = 1) {
    super(dim);
    this.color = new Color(color);
    this.intensity = intensity;
  }
}

export class AmbientLight extends Light {
  override type = 'AmbientLight';
  readonly isAmbientLight = true;

  constructor(dim: number, color: ColorRepresentation = 0xffffff, intensity = 0.4) {
    super(dim, color, intensity);
  }
}

export class DirectionalLight extends Light {
  override type = 'DirectionalLight';
  readonly isDirectionalLight = true;

  /**
   * Directional light shining from `this.position` toward the origin (or `target`).
   * Default position is along the positive diagonal (1, 1, 1, ...) in R^N.
   */
  constructor(dim: number, color: ColorRepresentation = 0xffffff, intensity = 0.8) {
    super(dim, color, intensity);
    this.position.setScalar(1);
  }
}
