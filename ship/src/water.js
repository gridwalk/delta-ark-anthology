import * as THREE from 'three/webgpu';
import {
  abs,
  clamp,
  color,
  float,
  floor,
  fract,
  fwidth,
  max,
  min,
  mx_noise_float,
  oneMinus,
  positionLocal,
  positionView,
  sin,
  smoothstep,
  step,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { sparseDots } from './dither.js';

// The light on the water (see `light` below).
const REACH = 80; // units from the ship where a wave starts and ends
const RIPPLES = 3; // ripples at the same time
const RIPPLE_LIFE = 5; // seconds
const RIPPLE_SPEED = 11; // units per second
const RIPPLE_WIDTH = 6; // units
const LIT_FROM = 0.27; // a cell with less light than this, from 0 to 1, stays dark

/**
 * A subdivided plane that shades its own grid and undulates on summed sine
 * waves.
 *
 * The grid is drawn in the fragment shader rather than built from line
 * geometry because GridHelper emits each line as a single full-width segment --
 * displacing its two endpoints would only tilt a straight line, never curve it.
 * Shading it also welds the lines to the surface however it deforms, and lets
 * the line weight stay constant in pixels.
 */
export function createWater({
  size,
  segments = 220,
  cell = 1,
  fadeNear,
  fadeFar,
  lineColor = 0xffffff,
  lineWeight = 1.0,
  drift = 0,
}) {
  // Pre-rotated so local XZ matches world XZ and we can displace Y directly.
  // `segments` per side. The waves' shortest wave is about 27 units long, so
  // a few units per segment keeps them smooth.
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  // Deliberately unrealistic: at 1 unit ~= 20 m, a physically-scaled 2 m swell
  // is invisible. This reads as gentle motion instead of vanishing.
  const amplitude = uniform(0.55);
  const speed = uniform(0.3);

  // Forward motion. The plane itself never moves -- only the pattern sampled
  // on it slides astern. Because the grid is built from fract() it repeats
  // forever, so there is nothing to run out of however long it runs, and no
  // seam to hide.
  const driftRate = uniform(drift);
  const planX = positionLocal.x.add(time.mul(driftRate));

  // Three waves at different wavelengths and headings, so the surface never
  // resolves into an obvious repeating pattern. Fed the drifting X too, so the
  // swell travels with the grid rather than standing still under it.
  const waveHeight = (x, z) => {
    const t = time.mul(speed);
    return sin(x.mul(0.16).add(t))
      .mul(0.5)
      .add(sin(z.mul(0.23).sub(t.mul(0.8))).mul(0.32))
      .add(sin(x.mul(0.09).add(z.mul(0.13)).add(t.mul(0.55))).mul(0.45))
      .mul(amplitude);
  };

  // Dividing by fwidth gives distance-to-line in pixels rather than world
  // units, so the grid holds a constant weight into the distance instead of
  // aliasing into moire.
  const gridMask = (spacing, weight) => {
    const c = vec2(planX, positionLocal.z).div(spacing);
    const d = abs(fract(c.sub(0.5)).sub(0.5)).div(fwidth(c));
    return oneMinus(smoothstep(float(0), weight, min(d.x, d.y)));
  };

  const material = new THREE.MeshBasicNodeMaterial();

  material.positionNode = vec3(
    positionLocal.x,
    positionLocal.y.add(waveHeight(planX, positionLocal.z)),
    positionLocal.z,
  );

  // With fadeNear equal to fadeFar the grid ends in a hard edge. smoothstep
  // is undefined when its edges meet, so that case gets a plain cut instead.
  // fadeShift moves the fade out by that many units. main.js sets it to how
  // much farther the camera is from the ship than in the start view, so the
  // grid around the ship fades at the same distance from the ship at any
  // zoom, and not only at the start view's distance.
  const fadeShift = uniform(0);
  const distance = positionView.length().sub(fadeShift);
  const fade =
    fadeFar > fadeNear
      ? oneMinus(smoothstep(float(fadeNear), float(fadeFar), distance))
      : step(distance, float(fadeFar));

  // Lines only, over nothing. There is no base surface colour: away from a
  // line the water renders black, so the grid reads as strokes on the
  // background rather than as a lit plane. It still writes depth, which is
  // what lets it occlude the hull below the waterline.
  const weight = uniform(lineWeight);

  // ── The light on the water ──────────────────────────────────────────────
  //
  // Every now and then, a wave of light goes over the grid from ahead of the
  // ship to behind it, as if the ship sails through it. It lights whole cells
  // with a few single dots (see sparseDots in dither.js). A large noise
  // that is fixed to the water lights only some patches of it. A click on the
  // water sends out a ring in the same way.
  const light = {
    level: uniform(0.04), // the share of dots in the brightest cell
    dot: uniform(1), // the size of a dot, in buffer pixels
    width: uniform(14), // of the wave, in units
    patch: uniform(16), // the size of the patches, in units
    front: uniform(-REACH * 2), // the place of the wave along the ship's axis
    ripples: Array.from({ length: RIPPLES }, () => uniform(new THREE.Vector3(0, 0, RIPPLE_LIFE))),
  };
  // Every pixel of a cell uses the cell's centre, so the cell lights as one.
  const plan = floor(vec2(planX, positionLocal.z).div(cell)).add(0.5).mul(cell);
  const centre = vec2(plan.x.sub(time.mul(driftRate)), plan.y);
  const noise = mx_noise_float(plan.div(light.patch));
  // 0 ahead of a front, 1 just behind it, then down to 0 over `width`.
  const band = (behind, rise, width) =>
    smoothstep(float(0), float(rise), behind).mul(oneMinus(smoothstep(float(rise), width, behind)));
  // The noise also bends the front, so it is not a straight line.
  const wave = band(centre.x.sub(light.front).add(noise.mul(10)), 3, light.width).mul(
    smoothstep(float(-0.35), float(0.3), noise),
  );
  let glow = wave;
  for (const ripple of light.ripples) {
    const left = oneMinus(ripple.z.div(RIPPLE_LIFE));
    const behind = ripple.z.mul(RIPPLE_SPEED).sub(centre.sub(ripple.xy).length());
    glow = max(glow, band(behind, 1.5, float(RIPPLE_WIDTH)).mul(left));
  }
  // A lit cell has at least the sparsest pattern, so `level` changes how many
  // dots a cell has, and not how many cells are lit.
  const lit = step(float(LIT_FROM), glow.mul(fade));
  const density = max(clamp(glow, 0, 1).mul(light.level), float(1.01 / 64)).mul(lit).mul(step(float(0.001), light.level));

  const grid = gridMask(float(cell), weight);
  material.colorNode = color(lineColor).mul(max(grid.mul(fade), sparseDots(density, light.dot)));

  const water = new THREE.Mesh(geometry, material);
  water.userData.fadeShift = fadeShift;
  water.userData.amplitude = amplitude;
  water.userData.speed = speed;
  water.userData.lineWeight = weight;
  water.userData.drift = driftRate;

  // Moves the light on by `delta` seconds. `tune` is TUNE.ocean in main.js,
  // and `dot` is the size of a dither dot in buffer pixels.
  let wait = 6; // seconds until the next wave
  let oldest = 0;
  water.userData.updateLight = (delta, tune, dot) => {
    light.level.value = tune.light;
    light.dot.value = dot;
    light.width.value = tune.width;
    light.patch.value = tune.patch;
    for (const ripple of light.ripples) {
      ripple.value.z = Math.min(ripple.value.z + delta, RIPPLE_LIFE);
    }
    // The bow points to +x, so the wave goes toward -x.
    const end = -REACH - tune.width;
    if (light.front.value > end) {
      light.front.value -= tune.speed * delta;
      return;
    }
    wait = Math.min(wait - delta, tune.every * 1.5);
    if (wait > 0) return;
    light.front.value = REACH;
    wait = tune.every * (0.5 + Math.random());
  };
  // Sends out a ring from a place on the water.
  water.userData.ripple = (x, z) => {
    light.ripples[oldest].value.set(x, z, 0);
    oldest = (oldest + 1) % RIPPLES;
  };
  water.userData.dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return water;
}
