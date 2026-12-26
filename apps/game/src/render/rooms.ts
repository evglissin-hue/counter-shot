// Inside the keep, for when it is opened (furnishings.ts says what is there):
// one instanced mesh of plain painted pieces that ride on the floors' boards
// and the walls' stones, and fall with them. (The lord's banners in both rooms
// are hangings.ts's, the limewash on the walls masonry.ts's.)

import * as THREE from "three/webgpu";
import { diffuseColor, float, fract, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { CastleLayout } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { furnish, type RoomPiece } from "./furnishings";
import { boxStoneGeometry } from "./geometry";
import { stoneTexture } from "./masonry";
import { Riders } from "./riders";
import { applyInstancing } from "./stoneMaterials";
import { boxUV, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import { sootOver, dustOver, wearVarying } from "./wearShading";

export class Rooms {
  readonly mesh: THREE.Mesh;
  readonly riders: Riders<RoomPiece>;

  constructor(layout: CastleLayout) {
    this.riders = new Riders(layout, furnish(layout), (_, i) => (i * 0.618034) % 1);
    const list = this.riders.list, n = Math.max(1, list.length), size = new Float32Array(n * 4), color = new Float32Array(n * 4), base = boxStoneGeometry(0), g = new THREE.InstancedBufferGeometry();
    list.forEach((p, i) => {
      size.set([p.hx, p.hy, p.hz, 0], i * 4);
      color.set([...p.color, 0], i * 4);
    });
    g.setIndex(base.index);
    g.setAttribute("position", base.attributes.position);
    g.setAttribute("normal", base.attributes.normal);
    g.setAttribute("iSize", new THREE.InstancedBufferAttribute(size, 4));
    g.setAttribute("iColor", new THREE.InstancedBufferAttribute(color, 4));
    this.riders.attach(g);
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.name = "rooms";
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = list.length > 0;
  }

  /** Once a frame: whole keeps hide all of it, and then one piece is drawn (in the dark), so that it is ready when a wall goes. */
  update(open: boolean) {
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = open ? this.riders.count : Math.min(1, this.riders.count);
  }

  private material(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "rooms";
    m.metalness = 0;
    m.roughness = 0.85;
    const I = applyInstancing(m), wear: N = wearVarying(), uv: N = boxUV(I.vLocal, I.vN);
    const dab: N = texture(stoneTexture(), uv.mul(0.8).add(vec2(I.vShade.mul(7.3), I.vShade.mul(3.1)))).r;
    // (The edge of a board is worn pale.)
    const paint: N = vec3(I.vCol.rgb).mul(dab.sub(0.5).mul(1.2).add(1)).mul(mix(float(0.86), float(1.14), fract(I.vShade.mul(5.3))));
    m.colorNode = dustOver(sootOver(paint, wear.y.min(1), dab, dab), wear.w, smoothstep(0.2, 0.8, dab));
    applyCloudShadow(m);
    const e = m as unknown as { emissiveNode: N };
    e.emissiveNode = e.emissiveNode.add(vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.09));
    return m;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
