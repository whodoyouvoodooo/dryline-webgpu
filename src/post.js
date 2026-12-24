// Everything between the drawn scene and the screen: contact shade, focus, hot air over the muzzle, glow and a light grade.
import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, sample, vec2, vec3, vec4, float, mix, max, smoothstep, length, screenUV, screenSize, screenCoordinate, uniform, time, If, Fn, Loop, uv, renderOutput, perspectiveDepthToViewZ } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { noise } from './noise.js';
import { clouds } from './clouds.js';

// Fire, smoke and tracers are light, not surface: they leave the stored surface directions as they are.
export const airy = (m) => { m.mrtNode = mrt({ normal: vec4(0) }); return m; };

export function post(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer), view = pass(scene, camera, { samples: 4 });
  const both = mrt({ output, normal: packNormalToRGB(normalView) }); both.setBlendMode('normal', new THREE.BlendMode(THREE.MaterialBlending)); view.setMRT(both); view.getTexture('normal').type = THREE.UnsignedByteType;
  const color = view.getTextureNode('output'), bend = view.getTextureNode('normal'), deep = view.getTextureNode('depth'), z = view.getViewZNode().negate();
  const lens = { near: uniform(0), haze: uniform(0), muzzle: uniform(new THREE.Vector2(0.5, 0.5)), shade: uniform(1), run: uniform(new THREE.Vector4()), shock: uniform(new THREE.Vector4()) };

  // Contact shade. It reaches centimetres on the hands and gun and metres in the range, so both get creases that fit them.
  const normal = sample((at) => unpackRGBToNormal(bend.sample(at))), occ = ao(deep, normal, camera), reach = smoothstep(0.7, 3.5, z);
  occ.resolutionScale = 0.5; occ.samples.value = 18; occ.radius = mix(float(0.075), float(1.3), reach); occ.thickness = mix(float(0.09), float(1.6), reach); occ.scale.value = 1.15;
  const smooth = denoise(occ.getTextureNode(), { depth: deep, normal, camera }); smooth.luminancePhi.value = 4; smooth.normalPhi.value = 24;

  // Smoke is worked out at half size. Each pixel takes the readings near it that lie at its own distance, so edges stay clean.
  const near = uniform(camera.near).onRenderUpdate(() => camera.near), far = uniform(camera.far).onRenderUpdate(() => camera.far), zAt = (at) => perspectiveDepthToViewZ(deep.sample(at).r, near, far).negate(), fog = clouds.view(z);
  const clouded = (rgb, at) => { const out = rgb.toVar(); If(clouds.v.on.greaterThan(0.5), () => { const half = vec2(2).div(screenSize), mid = zAt(at).toVar(), base = at.div(half).floor().add(0.5).toVar(), sum = vec4(0).toVar(), w = float(1e-5).toVar(); for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const u = base.add(vec2(x, y)).mul(half), d = length(u.sub(at).div(half)), k = float(1).div(zAt(u).sub(mid).abs().div(mid).mul(60).add(0.05)).mul(d.mul(d).mul(-0.9).exp()); sum.addAssign(fog.sample(u).mul(k)); w.addAssign(k); } const f = sum.div(w); out.assign(rgb.min(f.a.mul(f.a).mul(1000).add(2)).mul(f.a).add(f.rgb)); /* a glint of sun does not burn through */ }); return out; };

  const seen = Fn(() => {
    // Hot air rises off the muzzle after a long burst and bends what is behind it.
    const from = uv().sub(lens.muzzle).mul(vec2(screenSize.x.div(screenSize.y), 1)), plume = smoothstep(0.16, 0, length(from.mul(vec2(1, 0.55)).add(vec2(0, 0.05)))).mul(lens.haze), wave = vec2(noise(vec3(uv().mul(26), time.mul(2.6))), noise(vec3(uv().mul(26).add(9), time.mul(2.6)))).mul(plume).mul(0.0065);
    // The front of a blast bends the air in a ring.
    const ring = uv().sub(lens.shock.xy).mul(vec2(screenSize.x.div(screenSize.y), 1)), far1 = length(ring).max(1e-4), push = smoothstep(0.075, 0, far1.sub(lens.shock.z).abs()).mul(lens.shock.w).mul(0.028);
    const at = uv().add(wave).sub(ring.div(far1).mul(push)), c = color.sample(at).toVar(), k = lens.near.mul(smoothstep(0.3, 0.09, z)).toVar();
    // A touch of sharpening where neighbours differ little, so engraving and knit read; strong edges are left alone.
    const px = vec2(1).div(screenSize), round = color.sample(at.add(vec2(px.x, 0))).rgb.add(color.sample(at.sub(vec2(px.x, 0))).rgb).add(color.sample(at.add(vec2(0, px.y))).rgb).add(color.sample(at.sub(vec2(0, px.y))).rgb).mul(0.25), diff = c.rgb.sub(round), soft = c.rgb.add(0.02).mul(0.3); c.rgb.assign(c.rgb.add(diff.clamp(soft.negate(), soft).mul(0.45)));
    // When aiming the eye focuses past the gun, so what is closest goes soft.
    If(k.greaterThan(0.02), () => { const s = c.rgb.min(vec3(1.3)).toVar(), w = float(1).toVar(), r = k.mul(screenSize.y).mul(0.0145).div(screenSize), turn = noise(vec3(screenCoordinate.xy.mul(0.9), 1)).mul(3); Loop(28, ({ i }) => { const a = float(i).mul(2.39996).add(turn), q = float(i).add(0.5).div(28).sqrt(), u = screenUV.add(vec2(a.cos(), a.sin()).mul(q).mul(r)); s.addAssign(color.sample(u).rgb.min(vec3(1.3))); w.addAssign(1); }); c.assign(vec4(s.div(w), 1)); });
    // At a sprint the edges of the view run past, away from the middle and with the turn; what is held stays sharp. Ported from game-45 (streak.js).
    const off = uv().sub(0.5), weight = smoothstep(0.19, 0.64, length(off)).mul(lens.run.x);
    If(weight.greaterThan(0.01), () => { const way = off.mul(lens.run.z.max(0)).sub(vec2(lens.run.y.mul(0.52), 0)).mul(weight).mul(lens.run.w.mul(0.026).add(0.033)).mul(smoothstep(0.55, 2, z)), s = c.rgb.toVar(); Loop(6, ({ i }) => { s.addAssign(color.sample(at.sub(way.mul(float(i).add(1).div(6)))).rgb.min(vec3(4))); }); c.assign(vec4(s.div(7).mul(float(1).sub(weight.mul(0.17))), 1)); });
    // Shade is a little warm, as light that bounced; bright fire and sky stay untouched.
    const dark = mix(float(1), smooth.r.mul(0.86).add(0.14), lens.shade.mul(float(1).sub(k)).mul(smoothstep(3, 1, c.g)));
    return clouded(c.rgb.mul(vec3(dark.pow(0.95), dark, dark.pow(1.02))), at);
  })();
  const lit = seen.add(bloom(color, 0.12, 0.35, 3.2).rgb.mul(mix(float(1), fog.sample(uv()).a.mul(0.9).add(0.1), clouds.v.on))), grey = lit.dot(vec3(0.2126, 0.7152, 0.0722)), tint = mix(vec3(0.97, 0.995, 1.035), vec3(1.02, 1.0, 0.98), smoothstep(0.02, 0.9, grey));
  // AgX keeps detail in bright metal and dark polymer alike; contrast and colour are put back afterwards, on what the screen shows.
  const film = renderOutput(vec4(lit.mul(tint), 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb.clamp(0, 1), g2 = film.dot(vec3(0.2126, 0.7152, 0.0722)), rich = mix(vec3(g2), film, 1.2).clamp(0, 1), punch = mix(rich, rich.mul(rich).mul(vec3(3).sub(rich.mul(2))), 0.78);
  const edge = float(1).sub(smoothstep(0.5, 1.0, length(screenUV.sub(0.5).mul(vec2(1.15, 1)))).mul(0.3)), grain = noise(vec3(screenCoordinate.xy.mul(0.71), time.mul(31))).mul(0.014);
  pipeline.outputNode = vec4(punch.mul(edge).mul(grain.add(1)), 1);
  pipeline.outputColorTransform = false;
  return { pipeline: { render() { clouds.draw(renderer, camera); pipeline.render(); } }, lens, occ, smooth, fog };
}
