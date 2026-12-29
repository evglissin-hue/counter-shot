// The great gun on the hill, what stands round it, and the culvert under it (render/greatGun.ts, hillTops.ts, culvert.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three/webgpu";
import { HILL, HILL_MEN, STREAM, hillAt, hillFoot, hillYaw, streamUnder, valleyHeight } from "@keepfall/content";
import { DARK_AT, HALF_WALL, culvertGeometry, mouthAt } from "../src/render/culvert";
import { BORE_DEPTH, BORE_R, GreatGun, MUZZLE_Z, TURN, barrelGeometry } from "../src/render/greatGun";
import { HILL_PROPS } from "../src/render/hillTops";
import { placeBushes, placeReeds, placeRocks, sowTrees } from "../src/render/planting";
import { STREAM_STONES, hillEdge, payEdge, streamEdge, wayUpEdge } from "../src/render/valleyWays";

const mats = () => ({ wood: new THREE.MeshBasicMaterial(), iron: new THREE.MeshBasicMaterial(), rope: new THREE.MeshBasicMaterial() });
const GROUND = 6.5;
const gun = () => new GreatGun(mats(), () => GROUND);
const meshes = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((m) => void ((m as THREE.Mesh).isMesh && out.push(m as THREE.Mesh)));
  return out;
};
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

test("the muzzle is where it should be at any lay, and rolls back with the sledge", () => {
  const g = gun(), h = hillAt(), p = new THREE.Vector3();
  for (const yaw of [0, hillYaw(0), hillYaw(1), Math.PI / 2, -2]) for (const pitch of [-0.12, 0, 0.3, 0.6]) {
    g.set(yaw, pitch);
    g.muzzle(p);
    const flat = Math.cos(pitch) * MUZZLE_Z;
    assert.ok(p.distanceTo(new THREE.Vector3(h.x + Math.sin(yaw) * flat, GROUND + HILL_MEN.y + Math.sin(pitch) * MUZZLE_Z, h.z + Math.cos(yaw) * flat)) < 1e-5, `${yaw} ${pitch}: ${p.toArray()}`);
  }
  g.set(0, 0);
  g.aim(0, 0, 0.9, false);
  assert.ok(Math.abs(g.muzzle(p).z - (h.z + MUZZLE_Z - 0.9)) < 1e-5, "rolled back");
  g.dispose();
});

test("the bore is open, wide enough for the stone, and deep", () => {
  const m = new THREE.Mesh(barrelGeometry(), new THREE.MeshBasicMaterial());
  const ray = new THREE.Raycaster();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.1;
    ray.set(new THREE.Vector3(Math.sin(a) * 0.56, Math.cos(a) * 0.56, MUZZLE_Z + 1), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(m)[0];
    assert.ok(hit, "it has a bottom");
    assert.ok(MUZZLE_Z - hit.point.z >= 1.2, `${MUZZLE_Z - hit.point.z} m in`);
  }
  assert.ok(BORE_R >= 0.56 && BORE_DEPTH >= 1.2);
  m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox!;
  assert.ok(Math.abs(b.max.z - MUZZLE_Z) < 1e-5 && b.min.z > -2.25 && b.min.z < -2);
});

test("nothing of it goes into the ground, however it is laid, and it is a few draws", () => {
  const g = gun(), v = new THREE.Vector3();
  for (const yaw of [0, 1.3, 3, -2]) for (const pitch of [-0.12, 0.22, 0.6]) for (const back of [0, 0.9]) {
    g.set(yaw, pitch);
    g.aim(yaw, pitch, back, true);
    g.root.updateMatrixWorld(true);
    for (const m of meshes(g.root)) {
      const at = m.geometry.attributes.position;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld);
        assert.ok(v.y > GROUND - 0.01, `${m.name} at pitch ${pitch}: ${v.y}`);
      }
    }
  }
  const all = meshes(g.root);
  assert.ok(all.length <= 5, `${all.length} draws`);
  const n = all.reduce((s, m) => s + triangles(m.geometry), 0);
  assert.ok(n <= 9000, `${n} triangles`);
});

test("it turns no faster than its men can turn it, unless somebody rides it", () => {
  const g = gun(), p = new THREE.Vector3(), h = hillAt();
  const yaw = () => Math.atan2(g.muzzle(p).x - h.x, p.z - h.z);
  g.set(0, 0);
  g.aim(2, 0.6, 0, false);
  assert.ok(Math.abs(yaw()) < 1e-6, "not at once");
  g.update(1);
  assert.ok(Math.abs(yaw() - TURN) < 1e-6, `${yaw()}`);
  assert.ok((g.muzzle(p).y - GROUND - HILL_MEN.y) / MUZZLE_Z <= Math.sin(0.2) + 1e-6, "nor up");
  for (let i = 0; i < 200; i++) g.update(0.1);
  assert.ok(Math.abs(yaw() - 2) < 1e-6, "there in the end");
  g.aim(-2, 0, 0, false);
  g.update(1);
  assert.ok(Math.abs(yaw() - (2 + TURN)) < 1e-6, "the short way round");
  g.aim(0.5, 0.1, 0, true);
  assert.ok(Math.abs(yaw() - 0.5) < 1e-6, "ridden: at once");
});

test("blown off its bed its muzzle drops on the deck and it lies over, until its crew has it back; a new battle finds it whole", () => {
  const g = gun(), p = new THREE.Vector3(), v = new THREE.Vector3(), high = () => g.muzzle(p).y;
  g.set(0, 0.3);
  const was = high();
  const settle = (out: boolean) => {
    g.aim(0, 0.3, 0, true, out);
    for (let i = 0; i < 30; i++) g.update(0.05);
  };
  settle(true);
  assert.ok(high() < was - 1, `${was} to ${high()}`);
  g.root.updateMatrixWorld(true);
  for (const m of meshes(g.root)) for (let i = 0; i < m.geometry.attributes.position.count; i++) assert.ok(v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).y > GROUND - 0.01, `${m.name} in the ground`);
  settle(false);
  assert.ok(Math.abs(high() - was) < 1e-6, "back on its bed");
  g.aim(0, 0.3, 0, true, true);
  g.update(1);
  g.set(0, 0.3);
  assert.ok(Math.abs(high() - was) < 1e-6);
});

test("what stands on the top keeps clear of the men's places, both ways round, of both ways up and of the gun", () => {
  const h = hillAt();
  for (const castle of [0, 1]) {
    const yaw = hillYaw(castle), s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [x, z] of HILL_MEN.posts) {
      const px = c * x + s * z, pz = -s * x + c * z;
      for (const p of HILL_PROPS) assert.ok(Math.hypot(p.x - px, p.z - pz) - p.r >= 0.6, `a prop at ${p.x.toFixed(1)},${p.z.toFixed(1)} by the post ${x},${z} of castle ${castle}`);
    }
  }
  for (const p of HILL_PROPS) {
    const d = Math.hypot(p.x, p.z);
    assert.ok(d - p.r > 2.9 && d < 6, `on the top and off the turntable: ${d}`);
    assert.ok(wayUpEdge(h.x + p.x, h.z + p.z) >= p.r, `on a way up: ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
  }
});

test("the culvert's arches stand over the water, close the bank and reach the ground at both ends", () => {
  const ray = new THREE.Raycaster();
  for (const side of [1, -1] as const) {
    const mouth = mouthAt(side), geo = culvertGeometry(side, valleyHeight), m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    assert.ok(triangles(geo) <= 1500, `${triangles(geo)} triangles`);
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    assert.ok(b.min.y < STREAM.level - 1, "down to the bed");
    assert.ok(b.max.z - b.min.z > 12, "with its wings");
    const from = (u: number, y: number) => {
      ray.set(new THREE.Vector3(mouth.x + side * 4, y, mouth.z + u), new THREE.Vector3(-side, 0, 0));
      return ray.intersectObject(m)[0];
    };
    // Open over the water as far as the dark at the back.
    for (const u of [-2, 0, 2]) assert.ok(Math.abs((mouth.x - from(u, STREAM.level + 0.6).point.x) * side - DARK_AT) < 0.05, `the arch is open at ${u}`);
    // Stone over it, and the bank nowhere to be seen in front of the walls.
    for (let u = -4.5; u <= 4.5; u += 0.5) for (let y = STREAM.level + 0.1; y < 3; y += 0.3) {
      // (Below the open stream's own bank there is nothing to see: it is in the ground.)
      if (y < valleyHeight(mouth.x + side * 1.2, mouth.z + u) + 0.3) continue;
      const hit = from(u, y);
      assert.ok(hit, `a hole at ${u}, ${y.toFixed(1)}`);
      for (let x = mouth.x + side * 2; (x - hit.point.x) * side > 0.05; x -= side * 0.05) assert.ok(valleyHeight(x, mouth.z + u) < y + 0.25, `the bank before the wall at ${u}, ${y.toFixed(1)}`);
    }
    // The ends of the wings are in the ground.
    for (const u of [-HALF_WALL + 0.2, HALF_WALL - 0.2]) {
      const hit = from(u, STREAM.level - 0.5);
      const x = hit ? hit.point.x : mouth.x - side * 2;
      assert.ok(valleyHeight(x, mouth.z + u) > STREAM.level - 1.5, `${u}`);
    }
  }
});

test("nothing grows or lies on the hill, in the mouths or on the pay roads, and the water is not there under it", () => {
  for (const s of [...placeBushes(600), ...placeRocks(600), ...sowTrees()]) {
    assert.ok(hillEdge(s.x, s.z) > 0 || STREAM_STONES.some(([x]) => x === s.x), `on the hill: ${s.x.toFixed(1)},${s.z.toFixed(1)}`);
    assert.ok(payEdge(s.x, s.z + 75) > 0, `on a pay road: ${s.x.toFixed(1)},${s.z.toFixed(1)}`);
  }
  for (const r of placeReeds()) assert.ok(r.x > HILL.culvert.from + 2 || r.x < HILL.culvert.to - 2, `reeds at ${r.x}`);
  for (const [x] of STREAM_STONES) assert.ok(streamUnder(x) === 0 && (x > HILL.culvert.from + 1 || x < HILL.culvert.to - 1), `a stone at ${x}`);
  assert.ok(streamEdge(hillAt().x, hillAt().z) > 10, "no water on the hill");
  assert.ok(hillFoot(0).x === hillFoot(1).x && wayUpEdge(hillFoot(0).x, hillFoot(0).z) < 0);
  for (const u of [-20, 20]) assert.ok(payEdge(50, u + (u < 0 ? 6 : -6)) < 0.1 && payEdge(-60, u) === Infinity, "both pay roads on +x");
});
