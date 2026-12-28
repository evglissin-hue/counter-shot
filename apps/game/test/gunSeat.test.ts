// What a gunner sees of his own gun: however it is laid, the gun and all that stands about it stay under the cross. Built
// for real (three.js makes its shapes without a graphics card), at the finest and at the plainest.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { ASHWRIGHT_EMPLACEMENTS, BARREL, GAME_LAYOUT, WEAPONS, buildLayout } from "@keepfall/content";
import { Guns } from "../src/render/guns";
import { getNoiseTexture } from "../src/render/noiseTexture";
import { Sky } from "../src/render/sky";
import { EYE, eyeOf, sightOf } from "../src/ui/sightMarks";

const DEG = 180 / Math.PI;
const noise = getNoiseTexture(), guns = new Guns(noise, new Sky(noise));
guns.build(buildLayout(1, GAME_LAYOUT), ASHWRIGHT_EMPLACEMENTS);
const SEATS = ASHWRIGHT_EMPLACEMENTS.filter((e) => sightOf(WEAPONS[e.weapon], e.barrel).down > 0 && e.weapon !== "mortar");

/** The highest anything of gun `id` stands in its gunner's view within `side` degrees of the cross (degrees over it; below it, less than nothing). */
function highest(id: number, yaw: number, pitch: number, side: number): number {
  const e = ASHWRIGHT_EMPLACEMENTS.find((x) => x.id === id)!;
  guns.setPose(id, yaw, pitch, true);
  guns.root.updateMatrixWorld(true);
  const way = (p: number) => new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  const eye = new THREE.Vector3(e.x, e.y + EYE.up, e.z).addScaledVector(way(pitch), -EYE.back), view = way(pitch - sightOf(WEAPONS[e.weapon], e.barrel).down);
  const right = view.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), up = right.clone().cross(view), v = new THREE.Vector3();
  let best = -90;
  guns.root.children[ASHWRIGHT_EMPLACEMENTS.indexOf(e)].traverseVisible((o) => {
    const p = (o as THREE.Mesh).geometry?.attributes.position;
    if (!p) return;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).sub(eye);
      const ahead = v.dot(view);
      if (ahead < 0.1 || Math.abs(Math.atan2(v.dot(right), ahead)) * DEG > side) continue;
      best = Math.max(best, Math.atan2(v.dot(up), ahead) * DEG);
    }
  });
  return best;
}

test("nothing of a gun, nor of what stands about it, comes near the cross, however it is laid", () => {
  assert.equal(SEATS.length, 3);
  for (const e of SEATS) {
    const w = WEAPONS[e.weapon];
    for (let y = -1; y <= 1.01; y += 0.2) for (const p of [w.minPitch, 0, w.restPitch, w.maxPitch]) {
      const top = highest(e.id, e.baseYaw + y * e.yawLimit, p, 12);
      assert.ok(top < -4.5, `${e.weapon} at ${y.toFixed(1)} of its turn, ${p} rad: ${top.toFixed(1)} degrees from the cross`);
    }
  }
});

test("the gun one takes is drawn finely, and as the others are once one leaves it", () => {
  const count = (id: number) => {
    let n = 0;
    guns.root.children[id].traverseVisible((o) => (n += ((o as THREE.Mesh).geometry?.index?.count ?? 0) / 3));
    return n;
  };
  for (const e of SEATS) {
    guns.setPose(e.id, e.baseYaw, 0.05, false);
    const plain = count(ASHWRIGHT_EMPLACEMENTS.indexOf(e));
    guns.setPose(e.id, e.baseYaw, 0.05, true);
    const fine = count(ASHWRIGHT_EMPLACEMENTS.indexOf(e));
    guns.setPose(e.id, e.baseYaw, 0.05, false);
    assert.equal(count(ASHWRIGHT_EMPLACEMENTS.indexOf(e)), plain);
    assert.ok(fine > plain - 1500 && fine < plain + 20000, `${e.weapon}: ${plain} and ${fine} triangles`);
  }
});

test("over the great gun one sees what it is laid on: its muzzle stays well under the cross, however it is laid", () => {
  const w = WEAPONS.bombard, E = eyeOf("bombard"), s = sightOf(w, BARREL.bombard);
  // In the gun's own frame: the eye over the breech, looking `down` below the barrel's line; the lip of the muzzle and the hoops before it.
  for (const [z, r] of [[3, 0.95], [1.5, 0.9], [0, 0.9]]) {
    const under = Math.atan2(E.up - r, z + E.back) - s.down;
    assert.ok(under * DEG > 4, `${(under * DEG).toFixed(1)} degrees under the cross at ${z} m`);
  }
  // Its marks are for what stands there to be hit: the front towers and the keep, one over the other.
  assert.equal(s.cross, 100);
  assert.ok(s.marks.every((m, i) => i === 0 || m.below > s.marks[i - 1].below));
  assert.ok(s.marks.some((m) => m.at === 80 && m.below < 0 && m.below > -0.1));
});
