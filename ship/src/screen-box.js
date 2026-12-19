import { Vector3 } from 'three/webgpu';

const corner = new Vector3();

/**
 * The place of a world-space `box` in the picture of `camera`, as the
 * rectangle around its eight corners: the centre (`x`, `y`) and the half size
 * (`halfX`, `halfY`), in shares of the picture from its top left. Null when a
 * part of the box is level with the camera or behind it.
 *
 * `floor` cuts off the part of the box below that height.
 */
export function screenBox(box, camera, floor = -Infinity) {
  camera.updateMatrixWorld();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let n = 0; n < 8; n++) {
    corner.set(
      n & 1 ? box.max.x : box.min.x,
      n & 2 ? box.max.y : Math.max(box.min.y, floor),
      n & 4 ? box.max.z : box.min.z,
    );
    corner.applyMatrix4(camera.matrixWorldInverse);
    if (corner.z > -camera.near) return null;
    corner.applyMatrix4(camera.projectionMatrix);
    const x = (corner.x + 1) / 2;
    const y = (1 - corner.y) / 2;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, halfX: (x1 - x0) / 2, halfY: (y1 - y0) / 2 };
}
