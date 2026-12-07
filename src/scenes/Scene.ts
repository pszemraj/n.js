import { ObjectND } from '../core/ObjectND.js';
import { Color, ColorRepresentation } from '../math/Color.js';

/**
 * Root container for an N-dimensional scene graph (generalizes THREE.Scene).
 */
export class Scene extends ObjectND {
  override type = 'Scene';
  background: Color | null = null;
  readonly isScene = true;

  constructor(dim: number, background?: ColorRepresentation | null) {
    super(dim);
    if (background !== undefined && background !== null) {
      this.background = new Color(background);
    }
  }
}
