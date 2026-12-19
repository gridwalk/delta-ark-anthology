import { Matrix4, Vector2 } from 'three/webgpu';
import { abs, attribute, dot, float, floor, fract, normalLocal, select, sin, step, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';

/**
 * TEST: the faces of the cargo that the pixel smear works on (see smear.js).
 *
 * A face is in the zone when its container is inside the rectangle of the
 * hovered tile, and the face is one of a random share. The containers are
 * tested in the tile's own view, so the rectangle picks the same containers
 * here as it frames there.
 *
 * - `matrix`: from the cargo's space to the clip space of the tile's camera.
 * - `centre`: the rectangle's centre, as an offset from the tile's centre in
 *   shares of the tile, with y down.
 * - `half`: half the rectangle's size, in shares of the tile.
 * - `share`: the share of the faces that are in use, 0 to 1.
 * - `seed`: change it to choose other faces.
 */
export const zone = {
  matrix: uniform(new Matrix4()),
  centre: uniform(new Vector2()),
  half: uniform(0),
  share: uniform(0.5),
  seed: uniform(0),
};

/**
 * The green channel of a cargo material: 1 on cargo, and 2 on a face in the
 * zone. The other channels are in use (see highlight.js and ship.js).
 *
 * Every vertex of a face has the same normal and the same `mid`, the centre
 * of its container. Thus the whole face gets one answer, and its windows get
 * the same answer as the wall behind them.
 */
export function cargoMark() {
  const mid = attribute('mid', 'vec3');
  const clip = zone.matrix.mul(vec4(mid, 1));
  const place = vec2(clip.x, clip.y.negate()).div(clip.w).mul(0.5).sub(zone.centre);
  const inside = step(abs(place.x), zone.half).mul(step(abs(place.y), zone.half));
  const side = floor(normalLocal.mul(4).add(0.5));
  const random = fract(
    sin(dot(mid, vec3(12.9898, 78.233, 37.719)).add(dot(side, vec3(3.17, 7.31, 5.93))).add(zone.seed)).mul(43758.5453),
  );
  const chosen = varying(inside.mul(step(random, zone.share)));
  return select(chosen.greaterThan(0.5), float(2), float(1));
}
