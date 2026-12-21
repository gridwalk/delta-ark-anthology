import { Line2NodeMaterial, Mesh, MeshBasicNodeMaterial, RingGeometry, Vector3 } from 'three/webgpu';
import { Line2 } from 'three/addons/lines/webgpu/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';

const FORWARD = new Vector3(0, 0, 1);
const LINEAR = (t) => t;

/**
 * A white line between two points.
 *
 * The line is one segment from 0 to 1 along +Z. The object's position,
 * rotation and z scale put it in place. Its width is in screen pixels, so it
 * stays one thin line at any distance.
 *
 * Add it to the sea scene: that pass draws lines in their own colour, and the
 * compositor hides it where the ship is in front of it.
 */
export function createLine(scene, { width = 1 } = {}) {
  const geometry = new LineGeometry();
  geometry.setPositions([0, 0, 0, 0, 0, 1]);
  const material = new Line2NodeMaterial({ color: 0xffffff, linewidth: width, worldUnits: false });
  const line = new Line2(geometry, material);
  line.visible = false;
  line.frustumCulled = false;
  scene.add(line);
  const along = new Vector3();

  return {
    get visible() { return line.visible; },

    /** Draws the line from `from` to `to`. A line with no length is hidden. */
    place(from, to) {
      along.subVectors(to, from);
      const length = along.length();
      line.visible = length > 1e-3;
      if (!line.visible) return;
      line.position.copy(from);
      line.quaternion.setFromUnitVectors(FORWARD, along.divideScalar(length));
      line.scale.set(1, 1, length);
    },

    hide() {
      line.visible = false;
    },

    dispose() {
      line.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * A small open circle that always faces the camera, for the laser's tip.
 * `stroke` is the width of its line as a share of its radius.
 *
 * Its colour is brighter than white, so that the fog and the dither leave it
 * solid: a few pixels of a dot pattern do not read as a circle.
 */
export function createRing(scene, { stroke = 0.2 } = {}) {
  const geometry = new RingGeometry(1 - stroke, 1, 48);
  const material = new MeshBasicNodeMaterial();
  material.color.setScalar(4);
  const mesh = new Mesh(geometry, material);
  mesh.visible = false;
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    /** Puts the circle at `position`, `radius` world units wide, facing `camera`. */
    place(position, radius, camera) {
      mesh.visible = true;
      mesh.position.copy(position);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.setScalar(radius);
    },

    hide() {
      mesh.visible = false;
    },

    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * A line that grows out of a chunk: a short one under the thumbnail of a
 * hovered chunk (see updateStub in main.js), and the long laser of a chosen
 * chunk (see focusGroup in main.js). It is one line, so a click on a hovered
 * chunk turns the short line into the laser. The animation only moves the
 * line's tip.
 */
export function createLaser(scene, options) {
  const line = createLine(scene, options);
  const start = new Vector3();
  const tip = new Vector3(); // the line's end, as shown
  const tipFrom = new Vector3(); // the tip when the current move started
  const goal = new Vector3(); // where the tip goes
  let t = 1; // 0 to 1 through the current move
  let time = 1; // seconds for the current move
  let ease = LINEAR; // the pace of the current move
  // The depth of the move's start as a share of the depth of its goal, both
  // from the camera. A tip that comes toward the camera at an even pace in the
  // world speeds up on the screen. With this, its pace on the screen is even.
  let skew = 1;
  // Scratch values for trim, which runs on each frame.
  const nearPoint = new Vector3();
  const farPoint = new Vector3();
  const trimEnd = new Vector3();

  const stands = () => tip.distanceToSquared(start) > 1e-6;

  const apply = () => {
    const s = ease(t);
    tip.lerpVectors(tipFrom, goal, (s * skew) / (1 - s + s * skew));
    line.place(start, tip);
  };

  const move = (seconds, pace = LINEAR) => {
    ease = pace;
    skew = 1;
    tipFrom.copy(tip);
    t = 0;
    time = seconds;
  };

  return {
    start,
    tip,
    tipFrom,
    get visible() { return stands(); },
    get moving() { return t < 1; },

    /**
     * Shoots the line from `from` to `to` over `seconds`. If a line already
     * stands at `from`, its tip moves from where it is, so the line swings
     * and grows into the new one. `pace` eases the move: 0 to 1 in, 0 to 1 out.
     */
    fire(from, to, seconds, pace) {
      if (!stands() || start.distanceToSquared(from) > 1e-6) {
        start.copy(from);
        tip.copy(from);
      }
      move(seconds, pace);
      goal.copy(to);
      apply();
    },

    /** Moves the goal of the tip, without a restart of the animation. */
    follow(to, depths = 1) {
      skew = depths;
      goal.copy(to);
      apply();
    },

    /**
     * Ends the drawn line `pixels` before its tip on the screen of `camera`,
     * which is `width` by `height` pixels. It is for the circle at the tip, so
     * the line stops at the circle's edge. The tip stays where it is. Call it
     * on each frame, after the other changes.
     */
    trim(pixels, camera, width, height) {
      const near = nearPoint.copy(tip).applyMatrix4(camera.matrixWorldInverse).z;
      const far = farPoint.copy(start).applyMatrix4(camera.matrixWorldInverse).z;
      // A start behind the camera has no place on the screen.
      if (near >= 0 || far >= 0) return;
      const a = farPoint.copy(start).project(camera);
      const b = nearPoint.copy(tip).project(camera);
      const length = Math.hypot(((b.x - a.x) * width) / 2, ((b.y - a.y) * height) / 2);
      const s = length > pixels ? 1 - pixels / length : 0;
      // From a share of the line on the screen to a share of it in the world.
      const depths = far / near;
      line.place(start, trimEnd.copy(start).lerp(tip, (s * depths) / (1 - s + s * depths)));
    },

    /** Takes the line away at once. */
    clear() {
      t = 1;
      tip.copy(start);
      tipFrom.copy(start);
      goal.copy(start);
      apply();
    },

    /** Pulls the line back to its start over `seconds`. */
    retract(seconds, depths = 1) {
      move(seconds);
      skew = depths;
      goal.copy(start);
    },

    update(delta) {
      if (t >= 1) return;
      t = Math.min(1, t + delta / time);
      apply();
    },

    dispose() {
      line.dispose();
    },
  };
}
