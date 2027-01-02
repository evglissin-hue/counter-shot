// Rapier's page side keeps a list of every body and every collider, and since
// it knows soft bodies (0.21) it goes through both lists after every step, four
// times over, asking the engine about each: had the step made any, or taken any
// away? Only a soft body can do that, and this game has none. With twelve
// thousand stones it was two fifths of every tick. Taking a body out of the
// world went through the colliders once more besides, for each body: a
// bucketful of stones or a man's eleven parts leaving at once cost
// milliseconds. Neither says anything about the world itself: the same match
// comes out to the last bit.

import type { Rapier } from "./castleSim";

type World = InstanceType<Rapier["World"]>;

/** Leave out what Rapier does after a step for soft bodies alone. (For a world that has none.) */
export function trim(world: World) {
  const nothing = () => {};
  (world as unknown as { mapNewSoftBodies: () => void }).mapNewSoftBodies = nothing;
  // (A body's own colliders are struck off one by one before this is called.)
  (world.colliders as unknown as { unmapRemovedColliders: () => void }).unmapRemovedColliders = nothing;
}
