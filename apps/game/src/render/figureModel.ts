// The men's shapes (figureShapes.ts) as geometry, and the materials they are
// drawn with: one for whatever takes an instance's colour (coats, breeches,
// caps, plumes) and one for what does not (pikes, muskets, kegs).

import * as THREE from "three/webgpu";
import { attribute, diffuseColor, max, mix, normalGeometry, positionGeometry, texture, varying, varyingProperty, vec3 } from "three/tsl";
import { applyCloudShadow } from "./clouds";
import type { Shape } from "./figureShapes";
import { getNoiseTexture } from "./noiseTexture";
import { boxUV, type N } from "./tslUtils";
import { WEATHER } from "./weather";

export function shapeGeometry(s: Shape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
  g.setAttribute("aPaint", new THREE.Float32BufferAttribute(s.paint, 4));
  g.setIndex(s.idx);
  return g;
}

/** The light that comes back off the ground and whoever stands near, so a face or a coat turned from the sun is not a hole. */
function bounce(m: THREE.MeshStandardNodeMaterial, k: number) {
  const n = m as unknown as { emissiveNode: N | null };
  const back: N = vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(k);
  n.emissiveNode = n.emissiveNode ? n.emissiveNode.add(back) : back;
}

/** Cloth, skin, leather and steel on figures drawn with an instance colour: a face is a shade of that colour, or a colour of its own. */
export function figureMaterial(name: string): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = name;
  m.metalness = 0;
  m.roughness = 0.86;
  const paint: N = varying(attribute("aPaint", "vec4"), "vFigurePaint");
  // three multiplies a material's colour by the instance's afterwards, so a colour of its own is divided by it first.
  const own: N = varyingProperty("vec3", "vInstanceColor");
  // The brush in the cloth: a little lighter and darker over it, so a coat is not enamel.
  const brush: N = texture(getNoiseTexture(), boxUV(positionGeometry, normalGeometry).mul(1.7)).g.sub(0.5).mul(0.5).add(1);
  m.colorNode = mix(paint.rgb, paint.rgb.div(max(own, vec3(0.002))), paint.a).mul(brush);
  applyCloudShadow(m);
  bounce(m, 0.12);
  return m;
}

/** What men carry: every face in its own colour. */
export function kitMaterial(name: string): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = name;
  m.metalness = 0;
  m.roughness = 0.62;
  m.colorNode = (varying(attribute("aPaint", "vec4"), "vKitPaint") as N).rgb;
  applyCloudShadow(m);
  bounce(m, 0.08);
  return m;
}
