import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three/webgpu';

const DURATION = 1.2; // seconds for one flight

export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Softer in the middle: its top speed is about half that of the cubic ease.
export const easeInOutSine = (t) => (1 - Math.cos(Math.PI * t)) / 2;

/**
 * Camera flights that take over from the orbit controls and hand back after.
 *
 * A flight moves the orbit target in a straight line and the camera's offset
 * from the target in spherical coordinates, so the camera swings around the
 * ship on an arc instead of cutting through it. With flyWith, one point of the
 * ship goes in a straight line on the screen while the camera turns.
 */
export function createFlight(camera, controls) {
  let flight = null;

  const offsetOf = (position, target) =>
    new Spherical().setFromVector3(position.clone().sub(target));

  // Where `point` shows to a camera at `position` that looks at `target`: how
  // far across and up, as shares of its depth, and the depth.
  const eye = new PerspectiveCamera();
  const placeIn = (point, position, target) => {
    eye.up.copy(camera.up);
    eye.position.copy(position);
    eye.lookAt(target);
    eye.updateMatrixWorld();
    const p = point.clone().applyMatrix4(eye.matrixWorldInverse);
    return { x: -p.x / p.z, y: -p.y / p.z, depth: -p.z };
  };

  // Scratch values for update, so a flight allocates nothing per frame.
  const target = new Vector3();
  const offset = new Spherical();
  const back = new Vector3();
  const place = new Vector3();
  const lookFrom = new Vector3();

  return {
    /** How far the current flight is, 0 to 1. 1 when there is none. */
    get progress() { return flight ? flight.t : 1; },

    /** Flies to `position`, looking at `target`, over `duration` seconds. */
    fly(position, target, duration = DURATION, ease = easeInOutCubic) {
      const fromTarget = controls.target.clone();
      const from = offsetOf(camera.position, fromTarget);
      const to = offsetOf(position, target);
      // The orbit controls cannot look exactly along the vertical, so end a
      // hair short of it, the same as the controls would clamp to.
      to.makeSafe();
      // Turn the short way round, not through the far side of the ship.
      let turn = to.theta - from.theta;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;

      flight = { fromTarget, toTarget: target.clone(), from, to, turn, t: 0, duration, ease };
      controls.enabled = false;
    },

    /**
     * The same flight as `fly`, but `point` goes straight across the screen
     * from its place now to its place at the end, in `pointTime` seconds. The
     * turn and the distance take the whole `duration`.
     */
    flyWith(point, position, target, duration, ease, pointTime = duration) {
      const from = placeIn(point, camera.position, controls.target);
      const to = placeIn(point, position, target);
      this.fly(position, target, duration, ease);
      // A point behind the camera has no place on the screen.
      if (from.depth > 1 && to.depth > 1) flight.held = { point: point.clone(), from, to, share: pointTime / duration };
    },

    /** Advances a flight. Returns true while a flight owns the camera. */
    update(delta) {
      if (!flight) return false;

      flight.t = Math.min(1, flight.t + delta / flight.duration);
      const e = flight.ease(flight.t);
      const { from, to } = flight;

      target.lerpVectors(flight.fromTarget, flight.toTarget, e);
      offset.set(
        MathUtils.lerp(from.radius, to.radius, e),
        MathUtils.lerp(from.phi, to.phi, e),
        from.theta + flight.turn * e,
      );
      if (flight.held) {
        // The camera's direction comes from the arc. Its position is then the
        // one that shows the point at its place.
        const { point, from: a, to: b, share } = flight.held;
        const p = flight.ease(Math.min(1, flight.t / share));
        back.setFromSpherical(offset);
        camera.lookAt(lookFrom.copy(camera.position).sub(back));
        const depth = a.depth * Math.pow(b.depth / a.depth, e);
        place.set(MathUtils.lerp(a.x, b.x, p), MathUtils.lerp(a.y, b.y, p), -1);
        camera.position.copy(point).sub(place.multiplyScalar(depth).applyQuaternion(camera.quaternion));
        target.copy(camera.position).sub(back);
      } else {
        camera.position.setFromSpherical(offset).add(target);
        camera.lookAt(target);
      }
      controls.target.copy(target);

      if (flight.t >= 1) {
        flight = null;
        controls.enabled = true;
        // Sync the controls to where the flight left the camera.
        controls.update();
      }
      return true;
    },
  };
}
