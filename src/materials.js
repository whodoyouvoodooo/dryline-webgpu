// Shading for the body: skin with light scattering under the surface, wet tissue, x-ray, and the masks
// that open windows in clothes and skin. The scatter term is ported from motion-matching-web's look.js
// (after Penner's pre-integrated skin) to three's node materials.
import * as THREE from 'three/webgpu';
import { airy } from './post.js';
import { noise, relief } from './noise.js';
import { uniform, float, vec3, positionGeometry, positionWorld, positionViewDirection, normalView, diffuseColor, length, smoothstep, mix, select, abs, min, max, pow, clamp, uv, texture, normalMap, time, cameraPosition, normalize, normalWorld, attribute, varying, vec2 } from 'three/tsl';

export const LAYERS = ['Clothed', 'Section', 'Muscle', 'Organs', 'Skeleton', 'X-ray'];
export const U = {
  layer: uniform(0), first: uniform(0), head: uniform(new THREE.Vector3(0, -99, 0)), cut: uniform(9), gloves: uniform(1),
};

// Windows, as signed distances in metres in the rest pose, so a cut follows the flesh when it moves.
const P = positionGeometry;
const oval = (cx, cy, rx, ry) => { const x = P.x.sub(cx).div(rx), y = P.y.sub(cy).div(ry); return length(vec3(x, y, 0)).sub(1).mul(Math.min(rx, ry)); };
const front = (z) => float(z).sub(P.z);
export const torso = max(oval(0.0, 1.205, 0.098, 0.2), front(0.035));
export const inner = max(oval(0.012, 1.2, 0.072, 0.155), front(0.03));
const arm = max(P.x.add(0.225), float(-0.4).sub(P.x));                 // her right arm, elbow to wrist and above
const thigh = max(oval(0.112, 0.66, 0.062, 0.17), front(0.0));
const face = max(max(P.x.add(0.004), float(1.475).sub(P.y)), front(0.012));
export const opening = min(min(torso, arm), min(thigh, face));

const inSection = U.layer.equal(1);
const nearHead = U.first.greaterThan(0.5).and(abs(P.x).lessThan(0.3)).and( // not her forearms and hands: they may come this close
  length(positionWorld.sub(U.head)).lessThan(0.185));
const kept = P.z.lessThan(U.cut);                                        // the studio's slice, moving back from the front
const outer = select(inSection, opening.greaterThan(0), U.layer.lessThan(1));

const copy = (src, Type) => { const m = new Type(); for (const k in src) if (!/^(uuid|type|id|version|is[A-Z])/.test(k) && k in m && typeof src[k] !== 'function') try { m[k] = src[k]; } catch {} m.name = src.name; return m; };

// a lit rim along each cut
const lip = (color) => mix(color, vec3(0.95, 0.42, 0.06), inSection.select(float(1).sub(smoothstep(0.0012, 0.0028, abs(opening))), 0));

class SkinLight extends THREE.PhysicalLightingModel {
  direct(data, builder) {
    super.direct(data, builder);
    const { lightDirection, lightColor, reflectedLight } = data, nl = normalView.dot(lightDirection);
    const w = vec3(0.6, 0.24, 0.13).mul(0.6), wl = clamp(vec3(nl).add(w).div(w.add(1)), 0, 1);
    const scatter = max(wl.mul(wl).sub(max(nl, 0)), 0);
    reflectedLight.directDiffuse.addAssign(scatter.mul(0.85 / Math.PI).mul(lightColor).mul(diffuseColor.rgb).mul(vec3(1.25, 0.95, 0.85)));
  }
}
class SkinMaterial extends THREE.MeshPhysicalNodeMaterial { static get type() { return 'SkinMaterial'; } setupLightingModel() { return new SkinLight(this.useClearcoat); } }

export function skin(src, maps) {
  const m = copy(src, SkinMaterial), color = texture(maps.color, uv()).rgb, mr = texture(maps.mr, uv()), under = varying(attribute('under', 'float'));
  // Below the maps' own detail, which was made for a whole body: crossing creases, pores, blood near the surface, a darker tone in the folds.
  const hand = smoothstep(0.36, 0.42, abs(P.x)), q = P.mul(vec3(1, 1, 1)), lines = (f, s) => abs(noise(q.mul(f).mul(s))), crease = min(lines(520, vec3(1.7, 0.6, 1)), lines(470, vec3(0.6, 1.5, 1.2))), fine = smoothstep(0.0, 0.16, crease);
  const mottle = noise(P.mul(38)), blood = noise(P.mul(95)).mul(0.5).add(noise(P.mul(240)).mul(0.3)), warm = smoothstep(-0.25, 0.45, blood.add(mottle.mul(0.5))).mul(hand);
  // creases across the finger joints: a few on the back, two deep ones on the palm side; blood shows at the knuckles and tips
  const at = varying(attribute('finger', 'vec4')), top = smoothstep(-0.1, 0.5, at.z), warp = noise(P.mul(210)).mul(0.0007), fold = (s, r) => { const x = s.add(warp), k = x.div(r); return x.mul(6.2832 / 0.0027).cos().mul(0.5).add(0.5).pow(3).mul(k.mul(k).negate().exp()); };
  const folds = fold(at.x, mix(float(0.0022), float(0.0052), top)).max(fold(at.y, mix(float(0.0018), float(0.0034), top)).mul(0.8)), bump = (s, r) => s.div(r).pow(2).negate().exp();
  const flush = bump(at.x, 0.009).max(bump(at.y, 0.007).mul(0.7)).mul(top).max(smoothstep(0.72, 1, at.w)).mul(0.5);
  const tone = color.mul(mottle.mul(0.045).add(1)).mul(vec3(0.8, 0.735, 0.7)).mul(mix(vec3(1), vec3(1.02, 0.86, 0.82), warm.mul(0.28))).mul(mix(float(1), fine.mul(0.04).add(0.96), hand)).mul(mix(vec3(1), vec3(1.0, 0.82, 0.78), flush)).mul(folds.mul(-0.3).add(1));
  m.colorNode = lip(tone); m.normalNode = mix(normalMap(texture(maps.normal, uv()), vec2(1.25, 1.25)), relief(fine.mul(0.0001).sub(folds.mul(0.0006))), hand.mul(mix(float(0.2), float(0.6), folds))).normalize();
  m.roughnessNode = clamp(mr.g.mul(0.92).add(fine.oneMinus().mul(0.14)).add(blood.mul(0.08)), 0.34, 0.9); m.metalness = 0; m.metalnessMap = null;
  m.clearcoat = 0.08; m.clearcoatRoughness = 0.42; m.sheen = 0; m.envMapIntensity = 0.75;
  m.maskNode = outer.and(nearHead.not()).and(kept).and(under.lessThan(0.0035).or(U.gloves.lessThan(0.5)).or(U.layer.greaterThan(0))); m.maskShadowNode = outer; m.side = THREE.DoubleSide; return m;
}
export function cloth(src) {
  const m = copy(src, THREE.MeshPhysicalNodeMaterial);
  const dye = uniform(src.map ? src.color.clone() : new THREE.Color(...src.color.toArray().map((v) => Math.max(v, 0.036)))), base = src.map ? texture(src.map, uv()).rgb.mul(dye) : dye; // a uniform, so that all plain parts share one shader
  const near = float(1).sub(smoothstep(0.5, 2.2, length(positionWorld.sub(cameraPosition)))), knit = P.mul(vec3(1500, 1500, 1500)), weave = knit.x.sin().mul(knit.y.sin().add(knit.z.sin())).mul(0.5), lint = noise(P.mul(310)).mul(0.5).add(noise(P.mul(70)).mul(0.5)), fold = noise(P.mul(vec3(75, 26, 26)));
  m.colorNode = lip(base.mul(weave.mul(0.16).mul(near).add(lint.mul(0.2)).add(1))); if (!src.normalMap) m.normalNode = relief(weave.mul(0.00026).add(lint.mul(0.0007)).mul(near).add(fold.mul(0.0022)));
  m.maskNode = outer.and(nearHead.not()).and(kept); m.maskShadowNode = outer; return m;
}
// Hair, eyes, brows: part of the head. Gone in first person, but still in its shadow.
export function head(src) {
  const m = copy(src, THREE.MeshPhysicalNodeMaterial), all = select(inSection, opening.greaterThan(0).or(P.y.greaterThan(1.7)), U.layer.lessThan(1));
  if (/iris|cornea/i.test(src.name)) { m.clearcoat = 1; m.clearcoatRoughness = 0.03; m.roughness = 0.35; }
  m.maskNode = U.first.lessThan(0.5).and(all).and(kept); m.maskShadowNode = all; return m;
}

const BONE = /Cranium|Hands|Legs|Pelvis|Thorax|Vertebrae/, MUSCLE = /Muscle/, VESSEL = /Arteries|Veins/;
export const kindOf = (n) => (BONE.test(n) ? 'bone' : MUSCLE.test(n) ? 'muscle' : VESSEL.test(n) ? 'vessel' : n === 'Compression' ? 'cover' : n === 'Eyes' ? 'eye' : 'organ');
// Which systems each view shows. Section shows all of them through its windows.
export const SHOWS = [[], ['bone', 'muscle', 'vessel', 'organ', 'eye'], ['bone', 'muscle', 'cover', 'eye'], ['bone', 'vessel', 'organ', 'eye'], ['bone'], ['bone', 'organ', 'vessel']];

export function tissue(src, name) {
  const kind = kindOf(name), m = copy(src, THREE.MeshPhysicalNodeMaterial);
  const map = texture(src.map, uv()).rgb;
  const rich = { muscle: vec3(1.12, 0.78, 0.72), organ: vec3(1.05, 0.9, 0.88), vessel: vec3(1.1, 0.9, 0.95), bone: vec3(0.96, 0.9, 0.79), cover: vec3(1), eye: vec3(1) }[kind];
  // fibres and mottling below the texture's own detail, fading with nothing to hide when close
  const grain = kind === 'muscle' ? noise(P.mul(vec3(420, 60, 420))).mul(0.1).add(1) : noise(P.mul(180)).mul(0.07).add(1);
  const cavity = smoothstep(0.0, 0.55, map.r.max(map.g)).mul(0.3).add(0.7);
  let c = map.mul(rich).mul(grain).mul(cavity);
  if (kind === 'muscle') c = mix(c, vec3(0.6, 0.2, 0.12), inSection.select(float(1).sub(smoothstep(0.001, 0.0035, abs(inner))), 0));
  m.colorNode = c;
  m.roughness = { muscle: 0.42, organ: 0.3, vessel: 0.3, bone: 0.62, cover: 0.7, eye: 0.3 }[kind]; m.metalness = 0; m.metalnessMap = m.roughnessMap = null;
  m.clearcoat = { muscle: 0.45, organ: 0.8, vessel: 0.7, bone: 0.08, cover: 0, eye: 1 }[kind]; m.clearcoatRoughness = kind === 'eye' ? 0.04 : 0.26;
  // light bleeding through thin wet tissue at the rim
  const rim = pow(float(1).sub(clamp(normalView.dot(positionViewDirection), 0, 1)), 3);
  if (kind !== 'bone' && kind !== 'cover') m.emissiveNode = c.mul(rim).mul(vec3(0.35, 0.1, 0.07));
  m.side = THREE.DoubleSide;
  const window = { muscle: inner.greaterThan(0), cover: float(0).greaterThan(1), bone: name === 'Thorax' ? max(oval(0.03, 1.27, 0.05, 0.07), front(0.03)).greaterThan(0) : null }[kind];
  let mask = window ? select(inSection, window, float(1).greaterThan(0)) : float(1).greaterThan(0);
  m.maskNode = mask.and(nearHead.not()).and(kept); m.maskShadowNode = mask; return m;
}
// The shape of the body in the x-ray view.
export function ghost() {
  const m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const f = pow(float(1).sub(abs(normalWorld.dot(normalize(cameraPosition.sub(positionWorld))))), 2.2);
  m.colorNode = vec3(0.1, 0.42, 0.75).mul(f.mul(0.85).add(0.012)); m.maskNode = nearHead.not(); return m;
}
export function glow(name) {
  const m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), kind = kindOf(name);
  const f = pow(float(1).sub(abs(normalWorld.dot(normalize(cameraPosition.sub(positionWorld))))), 1.4);
  const c = { bone: vec3(0.55, 0.78, 0.95), organ: name === 'Heart' ? vec3(1, 0.16, 0.1) : vec3(0.75, 0.32, 0.2), vessel: name === 'Veins' ? vec3(0.08, 0.2, 0.75) : vec3(0.75, 0.08, 0.06) }[kind] ?? vec3(0);
  const beat = name === 'Heart' ? pow(time.mul(3.6).sin().mul(0.5).add(0.5), 4).mul(0.9).add(0.6) : float(1);
  m.colorNode = c.mul(f.mul(0.75).add(0.05)).mul(beat).mul(0.55); m.maskNode = nearHead.not(); return m;
}
