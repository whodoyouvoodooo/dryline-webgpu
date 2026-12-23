// The sun's shadow in two maps: a tight one around the shooter's hands and gun (under a millimetre a texel, so a sight
// shades the receiver and fingers shade the grip), and a wide one for the range. Where they meet, one fades into the other.
// Follows the pattern of three's CSMShadowNode, but the near box is placed by the game instead of cut from the view.
import * as THREE from 'three/webgpu';
import { Fn, float, max, mix, positionWorld, shadow, smoothstep, uniform, abs } from 'three/tsl';

class Caster extends THREE.Object3D { constructor() { super(); this.target = new THREE.Object3D(); this.castShadow = true; } }

export class TwoShadows extends THREE.ShadowBaseNode {
  static get type() { return 'TwoShadows'; }
  constructor(light, dir, sets) {
    super(light); this.dir = dir; this.at = uniform(new THREE.Vector3()); this.size = uniform(sets[0].half);
    this.across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(); this.along = new THREE.Vector3().crossVectors(dir, this.across).normalize();
    this.casters = sets.map((s) => {
      const c = new Caster(), sh = light.shadow.clone(); sh.camera = new THREE.OrthographicCamera(-s.half, s.half, s.half, -s.half, 0.5, 70); sh.mapSize = new THREE.Vector2(s.map, s.map);
      sh.bias = s.bias; sh.normalBias = s.lift; sh.radius = s.soft; c.shadow = sh; c.texel = (2 * s.half) / s.map; return c;
    });
  }
  setup(builder) {
    this.nodes ??= this.casters.map((c) => shadow(c, c.shadow));
    return Fn(() => {
      this.setupShadowPosition(builder);
      const d = positionWorld.sub(this.at), far = max(abs(d.dot(uniform(this.across))), abs(d.dot(uniform(this.along)))).div(this.size), out = smoothstep(0.82, 0.96, far);
      return mix(this.nodes[0], this.nodes[1], out);
    })();
  }
  // `near`: the middle of the hands and gun. `wide`: where the player stands. Both move in whole texels, so edges don't crawl.
  place(near, wide, parent) {
    [near, wide].forEach((p, i) => {
      const c = this.casters[i], t = c.texel, a = p.dot(this.across), b = p.dot(this.along), q = p.clone().addScaledVector(this.across, Math.round(a / t) * t - a).addScaledVector(this.along, Math.round(b / t) * t - b);
      if (!c.parent) parent.add(c, c.target); if (!i) this.at.value.copy(q);
      c.target.position.copy(q); c.position.copy(q).addScaledVector(this.dir, 32); c.updateMatrixWorld(); c.target.updateMatrixWorld();
    });
  }
}
