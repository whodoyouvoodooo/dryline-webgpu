// Guns that mods add. Each is built on one of the 70: it takes over that gun's place while it is out, so the hands, the reload,
// the sights and the attachments all go on working, and gives it back afterwards.
import * as THREE from 'three/webgpu';
import { float, mix, uniform, vec3, vec4 } from 'three/tsl';

const FIELD = { name: 0, rounds: 2, interval: 3, recoil: 4, ads: 5, zoom: 8, draw: 9 }; // where a gun's numbers sit in rack.json's kit
const INCH = 1 / 0.0254;
export class Arsenal {
  constructor(guns, trigger, voice) {
    Object.assign(this, { guns, trigger, voice }); this.list = []; this.over = new Map(); this.edits = new Map(); // over: base gun -> the added one in its place; edits: plain changes to a gun
    this.names = guns.kit.map((k) => k[0]); this.own = guns.kit.map((k) => [...k]); const equip = guns.equip.bind(guns), look = this; this.real = equip;
    guns.equip = (i) => { look.take(i, null); equip(i); };
    const dress = guns.attach?.dress.bind(guns.attach); if (dress) guns.attach.dress = async (b, env) => { const r = await dress(b, env); if (this.over.has(b.i)) await this.#wear(b.i, b); return r; }; // before it is first seen
  }
  id(gun) { if (typeof gun === 'number') return gun >= 0 && gun < this.own.length ? gun : -1; return this.names.findIndex((n) => n.toLowerCase() === String(gun).toLowerCase()); }
  find(gun) { return this.list.find((v) => v.id === gun || v.name === gun) ?? null; }
  static numbers(kit, t) { // a mod's words into the kit's places
    const k = [...kit]; for (const [n, i] of Object.entries(FIELD)) if (t[n] !== undefined) k[i] = n === 'name' ? String(t[n]) : Number(t[n]); if (t.rpm) k[3] = 60 / Number(t.rpm); if (t.auto !== undefined) k[1] = t.auto ? 'AUTO' : 'SEMI'; for (const i of Object.values(FIELD)) if (i && !Number.isFinite(k[i])) throw new Error(`a gun's number is not a number (${Object.keys(FIELD).find((n) => FIELD[n] === i)})`);
    k[2] = Math.max(1, Math.round(k[2])); k[3] = Math.max(0.01, k[3]); Object.assign(k, { damage: t.damage ?? kit.damage, pellets: t.pellets ?? kit.pellets, spreads: t.spread ?? kit.spreads, blood: t.blood ?? kit.blood }); return k;
  }
  add(mod, t) {
    const base = this.id(t.base ?? 'M4A1'); if (base < 0) throw new Error(`guns.add: there is no gun called ${t.base}`); if (!t.name) throw new Error('guns.add needs a name'); const id = `${mod}:${t.name}`; this.drop(id);
    this.list.push({ id, mod, name: String(t.name), base, t, kit: Arsenal.numbers(this.own[base], t) }); this.changed?.(); return id;
  }
  drop(id) { const v = this.find(id); if (!v) return; if (this.over.get(v.base) === v) this.take(v.base, null); this.list = this.list.filter((x) => x !== v); this.changed?.(); }
  dropAll(mod) { for (const v of this.list.filter((x) => x.mod === mod)) this.drop(v.id); for (const [i, l] of [...this.edits]) if (l.some((e) => e.mod === mod)) { this.edits.set(i, l.filter((e) => e.mod !== mod)); this.#kit(i); } }
  // Changes to a gun that is already there.
  edit(mod, gun, t) { const v = this.find(gun); if (v) { Object.assign(v.t, t); v.kit = Arsenal.numbers(v.kit, t); if (this.over.get(v.base) === v) { this.#kit(v.base); this.#wear(v.base); } return; } const i = this.id(gun); if (i < 0) throw new Error(`there is no gun called ${gun}`); const l = this.edits.get(i) ?? []; l.push({ mod, t }); this.edits.set(i, l); this.#kit(i); }
  get(gun) { const v = this.find(gun), i = v ? v.base : this.id(gun); if (i < 0) return null; const k = v ? v.kit : this.guns.kit[i]; return { id: v ? v.id : i, name: k[0], base: this.names[i], rounds: k[2], interval: k[3], rpm: Math.round(60 / k[3]), recoil: k[4], ads: k[5], zoom: k[8], auto: k[1] === 'AUTO', damage: k.damage ?? 1, custom: !!v }; }
  #kit(i) { const v = this.over.get(i); let k = v ? v.kit : this.own[i]; if (!v) for (const e of this.edits.get(i) ?? []) k = Arsenal.numbers(k, e.t); this.guns.kit[i] = v ? v.kit : k === this.own[i] ? [...k] : k; this.guns.attach?.kits.delete(i); if (this.trigger.live === i) this.trigger.left = Math.min(this.trigger.left, this.guns.kitOf(i)[2]); }
  // Puts `v` (or nothing) in gun i's place.
  take(i, v) { const was = this.over.get(i) ?? null; if (was === v) return; if (this.trigger.live === i) this.trigger.ammo[i] = this.trigger.left; const T = this.trigger; (this.rounds ??= new Map()).set(was ?? i, T.ammo[i]); if (v) this.over.set(i, v); else this.over.delete(i); this.#kit(i); T.ammo[i] = this.rounds.get(v ?? i) ?? this.guns.kitOf(i)[2]; delete T.modes[i]; if (T.live === i) { T.live = -1; T.left = T.ammo[i]; } this.#wear(i); }
  equip(gun) { const v = this.find(gun); if (v) { this.take(v.base, v); this.real(v.base); return; } const i = this.id(gun); if (i < 0) throw new Error(`there is no gun called ${gun}`); this.guns.equip(i); }
  current() { const i = this.guns.wanted, v = this.over.get(i); return v ? v.id : i; }
  // The mouse wheel goes through the 70 and then the added ones.
  next(d) { const all = [...this.own.keys(), ...this.list.map((v) => v.id)], at = all.indexOf(this.current()); this.equip(all[(at + d + all.length) % all.length]); }
  damage(i) { return this.guns.kit[i]?.damage ?? 1; }

  // What it looks like: another colour over the painted maps, or another model altogether.
  async #wear(i, made) {
    const job = this.guns.cache.get(i); if (!job) return; const b = made ?? await job.catch(() => null), v = this.over.get(i); if (!b || b.gone) return; const t = v?.t ?? {};
    if (t.tint && !b.dye) { b.dye = { c: uniform(new THREE.Color(1, 1, 1)), k: uniform(0), metal: uniform(-1), rough: uniform(-1) }; for (const m of b.mesh.material) { if (!m.colorNode) continue; const c = m.colorNode, l = c.rgb.dot(vec3(0.3, 0.6, 0.1)), rgb = mix(c.rgb, b.dye.c.mul(l.mul(2.2).add(0.12).min(1.3)), b.dye.k); m.colorNode = vec4(rgb, 1); if (m.metalnessNode) m.metalnessNode = b.dye.metal.lessThan(0).select(m.metalnessNode, b.dye.metal); if (m.roughnessNode) m.roughnessNode = b.dye.rough.lessThan(0).select(m.roughnessNode, mix(m.roughnessNode, b.dye.rough, float(0.8))); m.needsUpdate = true; } }
    if (b.dye) { b.dye.k.value = t.tint ? t.tint_strength ?? 1 : 0; if (t.tint) b.dye.c.value.set(t.tint); b.dye.metal.value = t.metal ?? -1; b.dye.rough.value = t.rough ?? -1; }
    b.guest?.removeFromParent(); b.guest = null; b.mesh.visible = true;
    if (t.model) { const s = await v.model?.catch((e) => { console.warn('mod gun', v.name, e); return null; }); if (!s || this.over.get(i) !== v || b.gone) return; const g = this.guns.attach?.guns[i], tag = g && (g.tag_holo ?? g.tag_scope ?? g.tag_reflex ?? g.tag_acog_2 ?? Object.values(g).find((x) => x?.m)), a = t.at ?? [0, 0, 0], r = t.turn ?? [0, 0, 0], D = Math.PI / 180, k = INCH, o = s.clone(true), box = new THREE.Group();
      o.position.set(a[2] ?? 0, a[1] ?? 0, -(a[0] ?? 0)); o.scale.multiplyScalar(t.scale ?? 1); o.rotation.set((r[0] ?? 0) * D, (r[1] ?? 0) * D, (r[2] ?? 0) * D); box.add(o); box.matrixAutoUpdate = false; const seat = tag?.m ? new THREE.Matrix4().set(...tag.m.flat(), 0, 0, 0, 1) : new THREE.Matrix4(); box.matrix.copy(seat).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(k, k, k)); o.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; } }); (tag ? b.bones[tag.bone] : b.holder).add(box); b.guest = box; if (t.hide_base !== false) b.mesh.visible = false; }
  }
}
