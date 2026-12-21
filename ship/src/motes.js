import { DoubleSide, DynamicDrawUsage, InstancedMesh, MathUtils, MeshBasicNodeMaterial, Object3D, PlaneGeometry, Vector3 } from 'three/webgpu';

const MOST = 400; // the most motes that air.count can show
const REACH = 18; // units from the middle of the field to its sides
const LOWEST = 0.8; // units above the water
const SWAY = 0.5; // units that a mote wanders from its path
const MID = 22; // units from the camera where a mote is one CSS pixel wide
const GLINT = 0.45; // the share of the time that a mote catches the light

// `value` in the range from -REACH to REACH around `middle`.
const wrap = (value, middle) => middle + MathUtils.euclideanModulo(value - middle + REACH, 2 * REACH) - REACH;

/**
 * A few specks that hang in the air.
 *
 * Each speck has a fixed place in the world, and the field repeats, so it is
 * around the camera in every view, and a camera move shows its depth. The
 * specks drift slowly toward the stern. Each one catches the light for some
 * seconds and then goes dark again, so only a part of them shows at a time.
 *
 * A speck is a few buffer pixels wide, and fewer the farther away it is. Its colour is
 * brighter than white, so that the dither leaves it whole: a speck in a dot
 * pattern flickers when it moves. So it is on or off, and never gray.
 *
 * Add it to the sea scene: the compositor hides a speck behind the ship, and
 * the fog uses its depth.
 */
export function createMotes(scene) {
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  material.color.setScalar(4);
  const mesh = new InstancedMesh(geometry, material, MOST);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const motes = Array.from({ length: MOST }, () => ({
    x: Math.random() * 2 * REACH,
    y: Math.random() * 2 * REACH,
    z: Math.random() * 2 * REACH,
    phase: Math.random() * Math.PI * 2,
    pace: 0.6 + Math.random() * 0.8,
  }));
  const middle = new Vector3();
  const place = new Object3D();
  const dark = Math.cos(Math.PI * GLINT);
  let gone = 0; // units that the air has drifted

  return {
    /**
     * `tune` is TUNE.air in main.js. `height` is the height of the view in CSS
     * pixels, and `ratio` is the buffer pixels in one of them.
     */
    update(time, delta, camera, tune, height, ratio) {
      mesh.count = Math.min(Math.round(tune.count), MOST);
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      gone += tune.drift * delta;
      // The field is in front of the camera.
      camera.getWorldDirection(middle).multiplyScalar(REACH * 0.8).add(camera.position);
      // The height of one buffer pixel, in units, one unit from the camera.
      const pixel = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))) / (height * ratio);
      place.quaternion.copy(camera.quaternion);
      for (let n = 0; n < mesh.count; n++) {
        const mote = motes[n];
        const t = time * 0.12 * mote.pace + mote.phase;
        place.position.set(
          wrap(mote.x - gone * mote.pace, middle.x) + Math.sin(t) * SWAY,
          wrap(mote.y, middle.y) + Math.sin(t * 1.3 + 1) * SWAY,
          wrap(mote.z, middle.z) + Math.cos(t * 0.9) * SWAY,
        );
        const lit = place.position.y > LOWEST && Math.cos(t * 2.7) > dark;
        const distance = place.position.distanceTo(camera.position);
        // Whole buffer pixels, so a speck does not change its shape as it moves.
        const width = Math.max(1, Math.round(ratio * tune.size * Math.min(MID / distance, 1.5)));
        place.scale.setScalar(lit ? width * pixel * distance : 0);
        place.updateMatrix();
        mesh.setMatrixAt(n, place.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },

    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
