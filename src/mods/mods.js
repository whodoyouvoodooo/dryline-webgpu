// Lua mods. Every folder in mods/ with a main.lua is one: its own Lua 5.4 state, with nothing but the functions of prelude.lua to
// reach the game through. Whatever a mod adds is written down under its name, so that switching it off or saving its file takes all of it back.
import * as THREE from 'three/webgpu';
import prelude from './prelude.lua?raw';
import { Arsenal } from './arsenal.js';
import { clip, say, away } from '../sound.js';
import { moment } from '../tune.js';

const KEY = 'dryline-mods', V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), num = (x, d = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : d), make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const MOST = 400; // things one mod may have in the world
const path = (f) => { const s = String(f).replace(/\\/g, '/'); if (s.split('/').includes('..') || /^[a-z]+:|^\//i.test(s)) throw new Error(`"${s}" is outside the mod's folder`); return s; };

export class Mods {
  constructor(G) {
    Object.assign(this, { G, list: [], scale: 1, clock: 0, uid: 1, things: new Map() }); this.arsenal = new Arsenal(G.guns, G.trigger, G.voice); this.arsenal.changed = () => this.#racks();
    try { this.on = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { this.on = {}; }
    this.hud = make('div'); this.hud.id = 'mods'; document.querySelector('#hud').append(this.hud);
    const shot = G.voice.shot.bind(G.voice); G.voice.shot = (space, last) => { const v = this.arsenal.over.get(G.trigger.live), s = v?.t.sound; if (s) clip(this.#url(v.mod, s), { gain: num(v.t.sound_gain, 0.6), rate: num(v.t.sound_rate, 1) }); else shot(space, last); };
    import.meta.hot?.on('dryline:mod', ({ id }) => { clearTimeout(this.later); (this.changed ??= new Set()).add(id); this.later = setTimeout(async () => { const l = [...this.changed]; this.changed.clear(); await this.scan(); for (const id of l) if (this.list.find((m) => m.id === id)?.on) await this.start(id); }, 150); });
  }
  #url(id, f) { return `/mods/${encodeURIComponent(id)}/${path(f).split('/').map(encodeURIComponent).join('/')}`; }
  async scan() { const l = await fetch('/mods/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []); for (const m of [...this.list]) if (!l.some((x) => x.id === m.id)) this.stop(m.id); this.list = l.map((x) => { const was = this.list.find((m) => m.id === x.id) ?? { run: null, log: [] }; return Object.assign(was, { id: x.id, name: x.name ?? x.id, text: x.description ?? '', by: x.author ?? '', version: x.version ?? '', files: x.files, bad: x.error ?? was.bad, on: this.on[x.id] ?? x.enabled !== false }); }); this.draw(); }
  async begin() { await this.scan(); for (const m of this.list) if (m.on) await this.start(m.id); }
  async set(id, on) { const m = this.list.find((x) => x.id === id); if (!m) return; m.on = this.on[id] = on; try { localStorage.setItem(KEY, JSON.stringify(this.on)); } catch { /* private window */ } if (on) await this.start(id); else this.stop(id); this.draw(); }

  async start(id) {
    const m = this.list.find((x) => x.id === id); if (!m) return; this.stop(id); m.bad = ''; m.log = []; const run = (m.run = { m, on: new Map(), filters: new Map(), timers: [], ui: new Map(), things: new Set(), lua: null, texts: {}, bad: new Map() });
    try {
      this.factory ??= (async () => { const [, wasm] = await Promise.all([import('../vendor/wasmoon/index.js'), import('../vendor/wasmoon/glue.wasm?url')]); return new globalThis.wasmoon.LuaFactory(wasm.default); })();
      const f = await this.factory; await Promise.all(m.files.filter((n) => n.endsWith('.lua')).map(async (n) => { run.texts[n] = await fetch(this.#url(id, n), { cache: 'no-store' }).then((r) => r.text()); }));
      const lua = await f.createEngine({ injectObjects: false, enableProxy: false, functionTimeout: 250 }); if (m.run !== run) { lua.global.close(); return; } run.lua = lua;
      lua.global.set('__h', this.#hand(run)); lua.doStringSync(prelude); lua.global.setTimeout(Date.now() + 3000); lua.global.loadString(run.texts['main.lua'], '@main.lua'); lua.global.runSync(0); lua.global.setTimeout(undefined);
      this.#call(run, 'start', {});
    } catch (e) { this.#fault(run, 'main.lua', e, true); }
    this.draw();
  }
  stop(id) {
    const m = this.list.find((x) => x.id === id), r = m?.run; if (!r) return; this.#call(r, 'stop', {}); m.run = null; for (const t of [...r.things]) this.#off(t); for (const e of r.ui.values()) e.remove(); this.arsenal.dropAll(id);
    if (this.slowed === r) this.scale = 1; if (this.fast === r) this.G.player.boost = this.G.player.spring = 1; r.on.clear(); r.timers = []; try { r.lua?.global.close(); } catch { /* already gone */ }
  }
  #fault(run, where, e, fatal) { const text = String(e?.message ?? e).split('\n').slice(0, 2).join(' '); run.m.bad = `${where}: ${text}`; console.warn(`mod ${run.m.id}`, where, e?.message ?? e); if (fatal) { const m = run.m; this.stop(m.id); } this.draw(); moment(`${run.m.name}: error, see Tab`); }
  #safe(run, where, f, ...a) { try { return f(...a); } catch (e) { const n = (run.bad.get(f) ?? 0) + 1; run.bad.set(f, n); if (n === 1 || n === 5) this.#fault(run, where, e); if (n >= 5) { for (const l of [...run.on.values(), ...run.filters.values()]) l.delete(f); run.timers = run.timers.filter((t) => t.f !== f); } return undefined; } } // five faults and it is dropped
  #call(run, event, data) { const l = run.on.get(event); if (l) for (const f of [...l.keys()]) this.#safe(run, event, f, data); }

  // From the game to the mods.
  wants(event) { return this.list.some((m) => m.run?.on.get(event)?.size); }
  emit(event, data = {}) { for (const m of this.list) if (m.run) this.#call(m.run, event, data); }
  filter(name, value, info = {}) { for (const m of this.list) { const l = m.run?.filters.get(name); if (l) for (const f of [...l.keys()]) { const v = this.#safe(m.run, name, f, value, info); if (typeof v === 'number' && Number.isFinite(v)) value = v; } } return value; }
  step(dt, live) {
    this.clock += dt; const { G } = this, w = G.player.walk;
    if (live) for (const k of G.input.hit) this.emit('key', { key: k });
    const state = { ground: G.player.ground, slide: w.slide > 0, dive: w.dive > 0, gun: this.arsenal.current(), load: G.trigger.load > 0, hp: G.squad?.team.you ?? 100 }, was = this.was ?? state; this.was = state;
    if (was.ground && !state.ground) this.emit('jump'); if (!was.ground && state.ground) this.emit('land'); if (!was.slide && state.slide) this.emit('slide'); if (!was.dive && state.dive) this.emit('dive'); if (was.gun !== state.gun) this.emit('equip', { gun: state.gun, name: G.guns.kit[G.guns.wanted]?.[0] }); if (!was.load && state.load) this.emit('reload', { gun: state.gun });
    if (state.hp < was.hp) this.emit('hurt', { amount: was.hp - state.hp, health: state.hp });
    for (const m of this.list) { const r = m.run; if (!r) continue; for (const t of [...r.timers]) if (this.clock >= t.at) { if (t.every) t.at = Math.max(t.at + t.every, this.clock); else r.timers = r.timers.filter((x) => x !== t); this.#safe(r, 'timer', t.f); } this.#call(r, 'tick', dt); }
  }

  // What Lua may call, for one mod.
  #hand(run) {
    const { G } = this, A = this.arsenal, id = run.m.id, squad = G.squad, unit = (w) => { const u = squad?.units.find((x) => x.id === w || x.name.toLowerCase() === String(w).toLowerCase()); if (!u) throw new Error(`nobody in the squad is called ${w}`); return u; };
    const listen = (map, name, f) => { if (typeof f !== 'function') throw new Error(`"${name}" needs a function`); const k = this.uid++; let l = map.get(name); if (!l) map.set(name, (l = new Map())); l.set(f, k); return k; };
    return {
      file: (n) => run.texts[path(n)], log: (s) => { console.log(`[${id}]`, s); run.m.log.push(s); if (run.m.log.length > 6) run.m.log.shift(); },
      on: (e, f) => listen(run.on, e, f), filter: (e, f) => listen(run.filters, e, f), off: (k) => { for (const m of [...run.on.values(), ...run.filters.values()]) for (const [f, n] of m) if (n === k) m.delete(f); run.timers = run.timers.filter((t) => t.id !== k); },
      emit: (e, d) => this.emit(String(e), d), timer: (s, every, f) => { if (typeof f !== 'function') throw new Error('a timer needs a function'); const k = this.uid++, t = Math.max(0.01, num(s, 1)); run.timers.push({ id: k, at: this.clock + t, every: every ? t : 0, f }); return k; },
      time: () => this.clock, time_scale: (k) => { if (k !== undefined && k !== null) { this.scale = THREE.MathUtils.clamp(num(k, 1), 0.05, 3); this.slowed = run; } return this.scale; }, key: (c) => G.input.held(String(c)),
      gun_add: (t) => { const g = A.add(id, t), v = A.find(g); if (t.model) v.model = this.#model(id, t.model); return g; }, gun_set: (g, t) => A.edit(id, g, t), gun_get: (g) => A.get(g) ?? undefined, gun_list: () => [...A.names, ...A.list.map((v) => v.id)], gun_equip: (g) => { G.free = false; A.equip(g); }, gun_current: () => A.current(), gun_ammo: (n) => { if (typeof n === 'number') G.trigger.left = Math.max(0, Math.min(n, G.guns.kitOf(Math.max(0, G.trigger.live))[2])); return G.trigger.left; },
      player: () => { const p = G.player, d = V(0, 0, -1).applyEuler(new THREE.Euler(G.look.pitch, G.look.yaw, 0, 'YXZ')), e = G.eyeAt; return { x: p.p[0], y: p.p[1], z: p.p[2], vx: p.v[0], vy: p.v[1], vz: p.v[2], yaw: G.look.yaw, pitch: G.look.pitch, ex: e.x, ey: e.y, ez: e.z, dx: d.x, dy: d.y, dz: d.z, ground: p.ground, crouch: p.walk.low, slide: p.walk.slide > 0, dive: p.walk.dive > 0, aim: G.trigger.zoom, sprint: G.trigger.run }; },
      player_set: (t) => { const p = G.player; if (t.x !== undefined) p.p = [num(t.x), num(t.y), num(t.z)]; if (t.px !== undefined) { p.v[0] += num(t.px); p.v[2] += num(t.pz); if (num(t.py)) { p.v[1] = num(t.py); p.ground = false; } } if (t.speed !== undefined) { p.boost = THREE.MathUtils.clamp(num(t.speed, 1), 0.1, 4); this.fast = run; } if (t.jump !== undefined) { p.spring = THREE.MathUtils.clamp(num(t.jump, 1), 0.1, 5); this.fast = run; } },
      health: (n) => { if (!squad) return 100; if (typeof n === 'number') squad.team.you = THREE.MathUtils.clamp(n, 1, 100); return squad.team.you; },
      spawn: (t) => this.#spawn(run, t), thing: (k, t) => this.#change(run, k, t), thing_off: (k) => { const o = this.things.get(k); if (o?.run === run) this.#off(k); },
      ray: (x, y, z, dx, dy, dz, far) => { const o = V(num(x), num(y), num(z)), d = V(num(dx), num(dy), num(dz)); if (d.lengthSq() < 1e-9) return undefined; d.normalize(); const h = G.range.cast(o, d, num(far, 100)), m = squad?.contact(o, d, h?.t ?? num(far, 100)); return m ? { x: m.p.x, y: m.p.y, z: m.p.z, distance: m.t, who: m.agent.name, head: !!m.head } : h ? { x: h.p.x, y: h.p.y, z: h.p.z, nx: h.n.x, ny: h.n.y, nz: h.n.z, distance: h.t, thing: h.box?.thing } : undefined; },
      floor: (x, z, top) => G.player.floorAt(num(x), num(z), num(top, 3)), explode: (x, y, z, s) => G.rockets.boom(V(num(x), num(y), num(z)), V(0, 1, 0), THREE.MathUtils.clamp(num(s, 1.6), 0.2, 6)), smoke: (x, y, z) => (squad ? squad.smoke.add([num(x), num(y), num(z)]) : G.clouds.add([num(x), num(y), num(z)])),
      blood: (x, y, z, dx, dy, dz, o) => G.blood.burst(V(num(x), num(y), num(z)), V(num(dx), num(dy), num(dz)).normalize(), { n: Math.min(60, num(o.strands, 12)), v: num(o.speed, 5), r: num(o.size, 0.005), wide: num(o.wide, 0.4), mist: num(o.mist, 1) }), gore: (x, y, z, n) => G.blood.pieces(V(num(x), num(y), num(z)), V(0, 1, 0), Math.min(24, num(n, 8)), 4),
      fracture: (t) => { const o = this.things.get(t); if (!G.breakables) throw new Error('nothing here can break'); if (o) { G.breakables.shatter(o.box, V(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z), V(0, 0, 0), 1); } },
      squad: () => (squad?.units ?? []).map((u) => ({ id: u.id, name: u.name, x: u.p[0], y: u.p[1], z: u.p[2], health: u.hp, active: !!u.active, role: u.role })), squad_hurt: (w, n, kind) => { const u = unit(w); if (!u.hp || !u.parts?.length) return; const c = u.parts.find((q) => q[5] === 'Spine2') ?? u.parts[0], p = V(c[0], c[1], c[2]), d = p.clone().sub(G.eyeAt).setY(0).normalize(); squad.tag({ agent: u, t: 1, head: false, part: c[5], dir: d, p }, kind, num(n, 30) / (squad.hurts[kind]?.[0] ?? 21)); }, squad_reset: () => squad?.reset(), squad_say: (w, text) => squad?.speak(unit(w), String(text).slice(0, 120)),
      sound: (n, t) => { let d = 0, side = 0; if (t.x !== undefined) { const p = V(num(t.x), num(t.y), num(t.z)).sub(G.eyeAt); d = p.length(); side = p.dot(V(1, 0, 0).applyQuaternion(G.camera.quaternion)) / Math.max(0.01, d); } const gain = num(t.gain, 0.4), rate = num(t.rate, 1); if (/\.(mp3|ogg|wav)$/i.test(n)) clip(this.#url(id, n), { gain: gain * Math.min(1, 9 / (d + 4)), rate, pan: side * Math.min(0.75, d / 6) }); else if (d) away(n, d, side, gain, rate); else say(n, gain, rate); },
      ui: (k, text, t) => this.#ui(run, String(k), text, t), ui_off: (k) => { run.ui.get(String(k))?.remove(); run.ui.delete(String(k)); }, toast: (s) => moment(String(s).slice(0, 80)),
      store_get: (k) => { try { return JSON.parse(localStorage.getItem(`dryline-mod-${id}-${k}`)) ?? undefined; } catch { return undefined; } }, store_set: (k, v) => { try { localStorage.setItem(`dryline-mod-${id}-${k}`, JSON.stringify(v ?? null)); } catch { /* full or private */ } },
    };
  }

  async #model(id, f) { this.loader ??= import('three/addons/loaders/GLTFLoader.js').then((m) => new m.GLTFLoader()); return (await (await this.loader).loadAsync(this.#url(id, f))).scene; }
  #spawn(run, t) {
    if (run.things.size >= MOST) throw new Error(`a mod may have ${MOST} things in the world at once`); const k = this.uid++, { G } = this, s = Array.isArray(t.size) ? t.size.map((x) => Math.max(0.01, num(x, 1))) : [0, 0, 0].map(() => Math.max(0.01, num(t.size, 1))); while (s.length < 3) s.push(s[s.length - 1]);
    this.shapes ??= { box: new THREE.BoxGeometry(1, 1, 1), sphere: new THREE.SphereGeometry(0.5, 24, 16), cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 24) }; const mesh = new THREE.Mesh(this.shapes[t.shape] ?? this.shapes.box, new THREE.MeshStandardNodeMaterial({ color: t.color ?? '#7d9db3', roughness: num(t.rough, 0.8), metalness: num(t.metal, 0) })); mesh.castShadow = mesh.receiveShadow = true; mesh.scale.set(...s);
    const o = { id: k, run, mesh, size: s, yaw: num(t.yaw), weapon: t.weapon ? String(t.weapon) : '', category: String(t.category ?? 'Weapon'), frame: new THREE.Box3(V(-0.5, -0.5, -0.5), V(0.5, 0.5, 0.5)), at: [num(t.x), num(t.y), num(t.z)], box: null }; if (t.solid !== false) { o.box = { min: [0, 0, 0], max: [0, 0, 0], kind: t.breakable ? 'brittle' : 'mod', thing: k, color: t.color }; G.range.boxes.push(o.box); } this.things.set(k, o); run.things.add(k); G.scene.add(mesh); this.#change(run, k, t);
    if (t.model) this.#model(run.m.id, t.model).then((g) => { if (!this.things.has(k)) return; const c = g.clone(true); c.scale.setScalar(num(t.scale, 1)); c.position.y = -s[1] / 2; c.traverse((x) => { if (x.isMesh) x.castShadow = x.receiveShadow = true; }); const h = new THREE.Group(); h.add(c); h.position.copy(mesh.position); h.rotation.copy(mesh.rotation); G.scene.add(h); mesh.removeFromParent(); o.mesh = h; o.frame = new THREE.Box3(V(-s[0] / 2, -s[1] / 2, -s[2] / 2), V(s[0] / 2, s[1] / 2, s[2] / 2)); }, (e) => this.#fault(run, t.model, e));
    return k;
  }
  #change(run, k, t) {
    const o = this.things.get(k); if (!o || o.run !== run) return; const a = o.at; ['x', 'y', 'z'].forEach((n, i) => { if (t[n] !== undefined) a[i] = num(t[n]); }); if (t.yaw !== undefined && t.yaw !== null) o.yaw = num(t.yaw); const { mesh: m, size: s, box: b } = o; m.position.set(a[0], a[1] + s[1] / 2, a[2]); m.rotation.y = o.yaw; if (m.material) { if (t.color) m.material.color.set(t.color); if (t.glow !== undefined) { m.material.emissive.set(t.color ?? m.material.color); m.material.emissiveIntensity = num(t.glow); } }
    if (b) { const c = Math.abs(Math.cos(o.yaw)), q = Math.abs(Math.sin(o.yaw)), w = (s[0] * c + s[2] * q) / 2, d = (s[0] * q + s[2] * c) / 2; b.min = [a[0] - w, a[1], a[2] - d]; b.max = [a[0] + w, a[1] + s[1], a[2] + d]; this.G.range.moved(b); }
  }
  weapons() { return [...this.things.values()].flatMap((o) => { if (!o.weapon) return []; o.mesh.updateMatrixWorld(); return [{ id: 'mod' + o.id, kind: o.category, name: o.weapon, matrix: o.mesh.matrixWorld, box: o.frame }]; }); }
  #off(k) { const o = this.things.get(k); if (!o) return; this.things.delete(k); o.run.things.delete(k); o.mesh.removeFromParent(); o.mesh.material?.dispose?.(); if (o.box) this.G.range.drop(o.box); }
  broke(box) { if (box.thing) { const o = this.things.get(box.thing); if (o) { this.#off(box.thing); this.#call(o.run, 'broken', { thing: box.thing, x: o.at[0], y: o.at[1], z: o.at[2] }); } } }

  #ui(run, k, text, t) {
    let e = run.ui.get(k); if (!e) { if (run.ui.size > 40) throw new Error('too many things on screen'); e = make('div'); e.append(make('span'), make('i')); run.ui.set(k, e); this.hud.append(e); }
    const at = (v, d) => (typeof v === 'number' ? `${v * 100}%` : d); e.style.left = at(t.x, '50%'); e.style.top = at(t.y, '70%'); if (t.size) e.style.fontSize = `${num(t.size, 16)}px`; if (t.color) e.style.color = String(t.color); e.style.transform = `translate(${t.align === 'left' ? 0 : t.align === 'right' ? -100 : -50}%,-50%)`; e.firstChild.textContent = String(text ?? ''); e.lastChild.style.display = t.bar === undefined ? 'none' : ''; if (t.bar !== undefined) e.lastChild.style.setProperty('--v', THREE.MathUtils.clamp(num(t.bar), 0, 1));
  }

  // In the Tab list.
  panel(el) { this.box = make('div', 'mods'); this.racks = make('div', 'racks'); el.append(this.racks, this.box); this.draw(); }
  #racks() { if (!this.racks) return; this.racks.replaceChildren(); if (!this.arsenal.list.length) return; this.racks.append(make('h2', '', 'From mods')); for (const v of this.arsenal.list) { const b = make('button', '', v.name); b.onclick = () => this.choose?.(v.id); this.racks.append(b); } }
  draw() {
    if (!this.box) return; this.box.replaceChildren(make('h2', '', 'Mods')); if (!this.list.length) this.box.append(make('p', '', 'Put a folder with a main.lua in mods/. See MODDING.md.'));
    for (const m of this.list) { const b = make('button', 'mod'); b.setAttribute('aria-pressed', String(!!m.on)); b.append(make('b', '', m.name), make('span', '', m.bad || m.text)); if (m.bad) b.classList.add('bad'); if (m.log.length) b.append(make('code', '', m.log.join('\n'))); b.onclick = () => this.set(m.id, !m.on); this.box.append(b); }
  }
}
