import * as THREE from 'three/webgpu';
import { post } from './post.js';
import { Database } from './mm/database.js';
import { Motion } from './mm/motion.js';
import { GpuSearch } from './mm/gpuSearch.js';
import { Body } from './body.js';
import { Guns, Framing, POSE, selective, turn as tilt } from './guns/gun.js';
import { Handling, classOf } from './guns/handling.js';
import { Bench } from './guns/bench.js';
import { Laser } from './guns/laser.js';
import { heat } from './guns/finish.js';
import { Trigger } from './trigger.js';
import { Player } from './player.js';
import { Range } from './range.js';
import { Rooftops } from './rooftops.js';
import { Holster } from './holster.js';
import { Effects } from './effects.js';
import { Input } from './input.js';
import { Studio } from './studio.js';
import { LAYERS, U } from './materials.js';
import { say, ring, wake, away, hum, tick, GunSound } from './sound.js';
import { exit, glance } from './ballistics.js';
import { Feel } from './feel.js';
import { Fists } from './boxing.js';
import { Strikes, BLOWS } from './melee.js';
import { Leaps } from './leaps.js';
import { Parkour } from './parkour.js';
import { Knife, STROKE } from './knife.js';
import { Pad } from './pad.js';
import { Assist } from './assist.js';
import { Overhead } from './overhead.js';
import { Sight } from './sight.js';
import { Squad } from './squad/squad.js';
import { SquadHud } from './squad/hud.js';
import { Lab, Drills } from './lab.js';
import { clouds } from './clouds.js';
import { Rockets, LAUNCHERS } from './rockets.js';
import { blade } from './guns/tables.js';
import { Tune, moment } from './tune.js';
import { Glass } from './glass.js';
import { Fuel } from './fuel.js';
import { Rope } from './rope.js';
import { Air } from './air.js';
import { Route } from './route.js';
import { Blood } from './blood/blood.js';
import { Mods } from './mods/mods.js';
import { Barrel } from './barrel.js';
import { Spotter } from './spot.js';
import { Breakables } from './breakables.js';

const $ = (s) => document.querySelector(s), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { clamp, damp } = THREE.MathUtils;
const CYCLED = new Set([7, 8, 14, 37, 62, 63, 64, 65, 66]); // nothing leaves these on firing: revolvers, break-actions, launchers
const VIEWS = ['First person', 'Third person', 'Over the shoulder', 'From above'], NAMED = ['first', 'third', 'shoulder', 'top'];
const status = (t) => ($('#say').textContent = t), asked = new URLSearchParams(location.search);

async function start() {
  if (!navigator.gpu) throw new Error('This needs a browser with WebGPU, such as current Chrome or Edge.');
  const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' }); await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU did not start. Check that graphics acceleration is on.');
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMappingExposure = 1.0;
  document.body.prepend(renderer.domElement); const canvas = renderer.domElement; canvas.tabIndex = 0;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(63, 1, 0.02, 1000);
  const { pipeline, lens, occ, smooth } = post(renderer, scene, camera);
  let scale = Number(asked.get('scale')) || 1;
  const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * scale); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);

  status('Loading the range, the guns and the motion');
  const old = asked.get('mocap') === 'old'; // the smaller, first set, to compare
  const [range, table, extra, data] = await Promise.all([(asked.get('map') === 'rooftops' ? Rooftops : Range).load(scene, renderer), fetch('/guns/rack.json').then((r) => r.json()), fetch('/guns/data.json').then((r) => r.json()), Promise.all((old ? ['database'] : ['motion', 'motion-2']).map((n) => fetch(`/data/${n}.bin`).then((r) => { if (!r.ok) throw new Error(`public/data/${n}.bin is missing. Run: python tools/mocap.py`); return r.arrayBuffer(); })))]);
  const db = old ? Database.parse(data[0]) : Motion.parse(...data); if (old) db.buildFeatures();
  const [body, strikes, leaps, tricks] = await Promise.all([Body.load(renderer, db, status), Strikes.load(), Leaps.load(), Parkour.load()]); scene.add(body.model); body.strikes = strikes; body.leaps = leaps; body.tricks = tricks;
  if (!asked.has('cpu')) body.mm.gpu = new GpuSearch(renderer.backend.device, db);
  const glint = range.reflections(renderer), guns = await Guns.load(table, renderer, glint), framing = new Framing(), player = Object.assign(new Player(range.boxes), { tricks }), fx = await Effects.load(scene, say), hold = new Handling(extra), voice = new GunSound(extra), input = new Input(canvas); scene.add(guns.root, guns.nursery); clouds.range = range;
  guns.equip(Number(asked.get('gun')) || 0);
  let squad = null; if (range.start) player.p = range.start; if (!asked.has('solo') && !range.endless) { status('Calling the squad'); squad = await Squad.load(body, guns, scene, range, fx).catch((e) => { console.warn('squad', e); return null; }); }
  const feel = new Feel(), fists = new Fists(), pad = new Pad(input), assist = new Assist(range, squad, pad), above = new Overhead($('#above'), range, squad, pad, input), sight = new Sight(scene, range), told = squad && new SquadHud(squad), lab = new Lab(squad), drills = new Drills(), tune = new Tune(), laser = new Laser(scene), bench = new Bench(guns, say, (i) => { if (i === trigger.live) { hold.gun = -1; trigger.left = Math.min(trigger.left, guns.kitOf(i)[2]); } }); player.tune = feel.tune = above.tune = tune; if (squad) squad.praise = moment;

  const look = { yaw: 0, pitch: 0 }, eyeAt = V(0, 1.6, 0); let gloves = !asked.has('bare'), free = asked.has('hands'), stroll = false, view = Math.max(0, NAMED.indexOf(asked.get('view'))), first = view === 0, over = 0, punched = 9, always = false, rush = false, rushed = -9, idle = 0, plugged, layer = 0, points = 0, streak = 0, blendView = first ? 0 : 1, picking = false, playing = false, now = 0;
  const studio = new Studio(body, camera, scene, range);
  const knife = new Knife(scene, strikes, (what, gain = 1, rate = 1) => { if (what === 'catch') { say('click', 0.3 * gain, 1.35); say('vest', 0.16 * gain, 1.7); ring(0.5 * gain); } else say('whoosh', gain, rate); });
  let mods = null; // Lua, once the rest stands
  let chosen = 0; // the fire selector was just moved
  let cut = null; // a knife's stroke on its way
  const trigger = new Trigger(guns, say, { cut: ({ heavy, high, stroke }) => { const b = BLOWS[STROKE[stroke]]; cut = { t: b.hit, high, b }; say('whoosh', heavy ? 0.52 : 0.4, heavy ? 1.05 : 1.55 + Math.random() * 0.2); say('whoosh', 0.16, heavy ? 2 : 2.7); ring(heavy ? 0.45 : 0.3); if (!first) strikes.start(STROKE[stroke]); swingAt('cut', b); }, shot: ({ pellets, spread, left, burst, power, zoom, last }) => {
    const line = new THREE.Quaternion().setFromEuler(new THREE.Euler(look.pitch + trigger.pitch + trigger.recoil, look.yaw + trigger.yaw, 0, 'YXZ')); // the aim, not the shaken camera
    const from = camera.position.clone(), dir = V(0, 0, -1).applyQuaternion(line), skip = first ? 0 : camera.position.distanceTo(eyeAt); let aim = dir, src = eyeAt; const muzzle = guns.muzzle(left) ?? eyeAt;
    if (view !== 3) { const goal = barrel.sighted(from, dir, skip); if (!first) src = barrel.source(eyeAt, muzzle); if (goal.distanceTo(src) < 0.35) src = eyeAt; aim = goal.sub(src).normalize(); }
    const side = V(1, 0, 0).applyQuaternion(line), up = V(0, 1, 0).applyQuaternion(line); let scored = 0, tagged = false;
    clouds.pierce(src, aim, hold.kind === 'shotgun' ? 0.62 : hold.kind === 'marksman' ? 0.52 : 0.4); if (LAUNCHERS[trigger.live]) { pellets = 0; rockets.fire(trigger.live, muzzle, eyeAt, aim, guns.along); } let met = null; const force = guns.kitOf(trigger.live).damage ?? 1, wound = (man, k) => squad.tag(man, hold.kind, mods.filter('damage', force * k, { who: man.agent.name, head: !!man.head, gun: mods.arsenal.current(), distance: man.t }));
    for (let j = 0; j < pellets; j++) {
      const s = spread + (j ? 0.044 : 0), a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * s, ray = aim.clone().addScaledVector(side, Math.cos(a) * d).addScaledVector(up, Math.sin(a) * d).normalize(), h = range.cast(src, ray), bit = breakables.cast(src, ray, h?.t ?? 150), man = squad?.contact(src, ray, (bit ?? h)?.t ?? 150); if (!j) met = man ? { x: man.p.x, y: man.p.y, z: man.p.z, who: man.agent.name, head: !!man.head } : h ? { x: h.p.x, y: h.p.y, z: h.p.z, nx: h.n.x, ny: h.n.y, nz: h.n.z, thing: h.box?.thing } : null;
      panes.pierce(src, ray, man?.t ?? bit?.t ?? h?.t ?? 90, { shotgun: 0.55, marksman: 2.5, pistol: 0.8 }[hold.kind] ?? 1);
      if (j < 3) fx.trail(muzzle, man ? man.p : bit ? bit.p : h ? h.p : src.clone().addScaledVector(ray, 80));
      if (man) { if (!tagged) { wound(man, 1); tagged = true; scored = man.head ? 10 : 7; } continue; }
      if (bit) { breakables.knock(bit, ray, hold.kind); if (j < 5) fx.spray(bit); continue; }
      if (!h) continue; fuel.shot(h, ray, hold.kind, force); if (breakables.strike(h, ray, hold.kind, force)) { fx.spray(h); continue; } range.mark(h, fx.bore); if (j < 5) fx.spray(h); const out = exit(h, ray, hold.kind), off = !out && j < 2 && glance(h, ray);
      if (out) { // through thin cover, with about half its force left
        range.mark(out, fx.bore * 1.25); fx.spray(out); const o = out.p.clone().addScaledVector(ray, 0.01), h2 = range.cast(o, ray), man = squad?.contact(o, ray, h2?.t ?? 150); fx.trail(o, man ? man.p : h2 ? h2.p : o.clone().addScaledVector(ray, 60));
        if (man) { if (!tagged) { wound(man, 0.55); tagged = true; scored = Math.max(scored, man.head ? 10 : 7); } } else if (h2) { range.mark(h2, fx.bore); fx.spray(h2); }
      } else if (off) { const o = h.p.clone().addScaledVector(h.n, 0.02), h2 = range.cast(o, off, 60); fx.trail(o, h2 ? h2.p : o.clone().addScaledVector(off, 40)); const [d, side] = hear(h.p); tick('whine', d, side); }
      if (h.plate && h.n.z > 0.5) { const p = h.plate.mesh, r = Math.hypot(h.p.x - p.position.x, h.p.y - p.position.y); scored = Math.max(scored, Math.max(1, 10 - Math.floor((r * 20) / p.scale.x))); }
    }
    const kit = guns.kitOf(trigger.live); squad?.heard(kit.quiet ? 7 : 25); squad?.passed(src, aim, range.cast(src, aim)?.t ?? 150); if (view === 3) above.kick(look.yaw, { shotgun: 0.3, marksman: 0.34, launcher: 0.5, pistol: 0.13, smg: 0.09, lmg: 0.1 }[hold.kind] ?? 0.12); pad.kick({ shotgun: 0.92, marksman: 0.92, launcher: 1, pistol: 0.38, smg: 0.45 }[hold.kind] ?? 0.55); hold.shot(power, zoom, burst, left); if (kit[3] > 0.03 || burst % 3 === 1 || last) voice.shot(range.space(eyeAt, look.yaw), last); if (guns.now) { fx.fire(muzzle, guns.along, burst === 1, kit); if (!CYCLED.has(trigger.live)) fx.eject(guns.port(left), left); }
    if (mods.wants('shot')) mods.emit('shot', { gun: mods.arsenal.current(), name: kit[0], x: muzzle.x, y: muzzle.y, z: muzzle.z, dx: aim.x, dy: aim.y, dz: aim.z, left: trigger.left, hit: met ?? undefined });
    if (scored) { points += scored; streak++; trigger.hit = 0.19; if (!tagged) { say('plate', 0.37, 0.95 + 0.032 * Math.min(streak, 6)); if (streak === 5 || streak === 20) moment(`${streak} in a row`); } $('#last').textContent = `+${scored}${streak > 4 ? `, ${streak} in a row` : ''}`; } else { streak = 0; $('#last').textContent = ''; }
  } });

  const breakables = new Breakables(scene, range, fx, (kind, p, k) => { const [d, side] = hear(p); tick(kind, d, side, k); }); if (squad) { squad.breaks = (h, way) => { fuel.shot(h, way, 'rifle', 0.7); breakables.strike(h, way, 'rifle', 0.7); }; squad.through = (o, d, far) => panes.pierce(o, d, far, 0.8); breakables.bump = (r, p, d, k) => { const c = r.parts?.find((q) => q[5] === 'Spine2') ?? r.parts?.[0]; if (c) squad.tag({ agent: r, t: 1, head: false, part: c[5], dir: d, p: V(c[0], c[1], c[2]) }, 'fist', k); }; }
  const panes = new Glass(scene, range, (p, k) => { const [d, side] = hear(p); for (let i = 0; i < (k > 1 ? 4 : k > 0.5 ? 2 : 1); i++) tick(k > 0.5 ? 'shatter' : 'whine', d, side, k * (0.6 + 0.5 * Math.random())); }), rope = (player.rope = new Rope(scene, range, say, $('#hud'))), route = new Route(scene, range, $('#hud'), moment, say); range.glazed = (l) => panes.fill(l); panes.fill(range.panes ?? []);
  const air = (player.air = new Air()), climb = player.tricks.climb, poise = player.tricks.balance; climb.say = say;
  const barrel = new Barrel(range, squad), spot = new Spotter($('#hud'), range, () => [...(squad?.weapons() ?? []), ...(mods?.weapons() ?? [])]);
  const hear = (p) => { const d = p.clone().sub(eyeAt), l = d.length(); return [l, clamp(d.dot(V(1, 0, 0).applyQuaternion(camera.quaternion)) / Math.max(0.01, l), -1, 1)]; };
  const rockets = new Rockets(scene, { fx, range, squad, feel, pad, camera, lens, hear, eye: () => eyeAt, score: (n) => { points += n; streak++; trigger.hit = 0.25; $('#last').textContent = `+${n}`; }, smoke: (p) => (squad ? squad.smoke.add([p.x, p.y, p.z]) : clouds.add([p.x, 0.02, p.z])) });
  const holster = new Holster(scene, say), stowed = () => !studio.on && (free || tricks.put) && !!guns.now && trigger.live >= 0 && !blade(trigger.live);
  const fuel = new Fuel(range, rockets, fx, (p, name, gain, rate) => { const [d, side] = hear(p); away(name, d, side, gain, rate); }); player.tricks.told = (move) => mods?.emit('parkour', { move }); player.tricks.jolt = (down) => { feel.jolt = -Math.min(0.09, down * 0.006); pad.kick(0.9); };
  const blood = new Blood(renderer, scene, range, squad, (kind, p, k = 1) => { const [d, side] = hear(p); if (d < 26) tick(kind, d, side, k); }); if (squad) { squad.blood = blood; const hit = blood.hit.bind(blood); blood.hit = (h, kind, ...o) => { const [d, side] = hear(h.p), n = 1 + Math.floor(Math.random() * 3); if (blood.much) away((kind === 'fist' ? 'punch' : kind === 'blade' ? 'slit' : 'pierce') + n, d, side, h.head ? 0.62 : 0.46, 0.9 + Math.random() * 0.2); return hit(h, kind, ...o); }; }
  let struckAt = 0; fx.struck = (h, steel) => { if (h.plate || now - struckAt < 0.03) return; struckAt = now; const [d, side] = hear(h.p); tick(steel ? 'steel' : 'concrete', d, side); };
  if (squad) squad.close = (p, gap) => { const [d, side] = hear(p); tick('pass', d, side, 1.2 - 0.6 * gap); feel.duress = Math.min(1, feel.duress + 0.4 - 0.2 * gap); if (first) feel.jolt += 0.008 * (Math.random() < 0.5 ? -1 : 1); };
  fx.casing = (p) => { const d = p.clone().sub(eyeAt); voice.casing(clamp(d.dot(V(1, 0, 0).applyQuaternion(camera.quaternion)) / 2, -0.8, 0.8)); };
  const setLayer = (i) => { layer = i; body.setLayer(i); };
  const pick = (on) => { if (on) { drills.toggle(false); lab.toggle(false); } else if (picking) document.activeElement?.blur?.(); picking = on; $('#pick').style.display = on ? 'grid' : 'none'; if (on) bench.draw(); if (on) document.exitPointerLock?.(); };
  const grab = () => view !== 3 && input.lock(); // from above, the pointer aims
  bench.panel($('#pick'));
  const groups = [['Originals', 0, 15], ['Assault rifles', 15, 25], ['Submachine guns', 25, 32], ['Pistols', 32, 44], ['Shotguns', 44, 48], ['Marksman and sniper rifles', 48, 55], ['Machine guns', 55, 63], ['Launchers', 63, 67], ['Added since', 67, 70]];
  for (const [name, a, b] of groups) { const h = document.createElement('h2'); h.textContent = name; $('#pick').append(h); for (let i = a; i < b; i++) { const e = document.createElement('button'); e.textContent = table.kit[i][0]; e.onclick = () => { free = false; guns.equip(i); pick(false); grab(); }; $('#pick').append(e); } }
  { const key = (k) => () => { pick(false); grab(); if (k) input.hit.add(k); }; pad.panel($('#pick'), [['Back to the game', key('')], ['Change the view', key('KeyV')], ['Hands or gun', key('KeyH')], ['Inspect the gun', key('KeyI')], ['Fire mode', key('KeyB')], ['Gloves on or off', key('KeyG')], ['Walk or run', key('KeyZ')], ['See inside the body', key('PadLayer')], ['Anatomy studio', key('KeyO')], ['Training lab', key('KeyN')], ['Drill records', key('KeyM')], ['Bullet time', key('KeyL')], ...(range.endless ? [['Run against the clock', key('KeyU')], ['Go to the range', () => (location.href = '/')]] : [['Go to the rooftops', () => (location.href = '/?map=rooftops')]]), ['Go to the rooms', () => (location.href = '/liminal.html')]]); } range.panel?.($('#pick'), player, moment); { const KEY = 'dryline-moves', set = { park: true, turn: true, cars: true }, box = document.createElement('div'), h = document.createElement('h2'); try { Object.assign(set, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* private window */ } const parkour = asked.has('moves') ? asked.get('moves') === 'parkour' : !!range.endless; player.parkour = parkour; const use = () => { player.tricks.enabled = parkour && set.park; player.tricks.spin = set.turn; if (range.traffic) range.traffic.on = set.cars; }; h.textContent = 'Parkour'; box.className = 'tune'; for (const [k, text] of [...(parkour ? [['park', 'Vaults, climbs, wall runs, rolls and flips'], ['turn', 'The view turns with rolls and flips']] : []), ...(range.traffic ? [['cars', 'Cars in the streets']] : [])]) { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'checkbox', checked: set[k] }); i.onchange = () => { set[k] = i.checked; use(); try { localStorage.setItem(KEY, JSON.stringify(set)); } catch { /* private window */ } }; l.append(i, ` ${text}`); box.append(l); } if (box.children.length) $('#pick').append(h, box); use(); } squad?.grudge.panel($('#pick')); assist.panel($('#pick')); tune.panel($('#pick')); blood.panel($('#pick')); spot.panel($('#pick')); breakables.panel($('#pick'));
  const begin = () => { playing = true; $('#start').style.display = 'none'; wake(); grab(); canvas.focus(); };
  canvas.addEventListener('click', () => { if (playing && !studio.on && !input.locked && view !== 3) { if (drills.open) drills.toggle(false); input.lock(); } });

  const setView = (v, now) => { { const n = range.endless ? 3 : 4; view = (v + n) % n; } first = view === 0; document.body.classList.toggle('above', view === 3); if (view === 3) document.exitPointerLock?.(); else { above.clear(); if (playing && !studio.on && !picking) input.lock(); } if (first && !now) { blendView = 0; over = 0; } if (now) { blendView = first ? 0 : 1; over = view === 2 ? 1 : 0; } };
  // A fist arrives: the first of the squad within reach, looking a little to each side and down.
  let mark = null; // who the blow is meant for
  const swingAt = (kind, b = fists.blow) => { // the nearest of them in front, and a step towards them when they are just out of reach
    const s = Math.sin(look.yaw), c = Math.cos(look.yaw); mark = null; let best = b.reach + 1.15; if (squad?.on && !squad.team.rest) for (const r of squad.units) { if (r.rest || !r.ready) continue; const x = r.p[0] - player.p[0], z = r.p[2] - player.p[2], d = Math.hypot(x, z); if (d < best && (-x * s - z * c) / Math.max(d, 0.01) > 0.8 && Math.abs(r.p[1] - player.p[1]) < 0.7) { best = d; mark = r; } }
    const gap = mark ? Math.max(0, best - (kind === 'kick' ? 0.98 : 0.82)) : kind === 'lunge' ? 0.32 : 0; if (gap > 0.05 && player.ground) { const x = mark ? (mark.p[0] - player.p[0]) / best : -s, z = mark ? (mark.p[2] - player.p[2]) / best : -c, v = Math.min(6.5, gap / b.hit * 1.15); player.toward = [x * v, z * v]; player.rush = b.hit; }
    if (free) strikes.start(kind);
  };
  // Where on them it lands: the jaw for fists, the ribs for a kick.
  const goalOf = () => { if (!mark) return null; const p = mark.parts?.find((q) => (fists.kind === 'kick' ? /Spine/.test(q[5]) : q[4])); return p ? V(p[0], p[1], p[2]).addScaledVector(V(p[0] - eyeAt.x, 0, p[2] - eyeAt.z).normalize(), -p[3] * 0.9) : null; };
  const land = (b = fists.blow, kind = 'fist') => { const yaw = look.yaw + trigger.yaw, pitch = view === 3 ? 0 : look.pitch + trigger.pitch + trigger.recoil; const ways = [[0, 0], [0, -0.21], [-0.16, -0.12], [0.16, -0.12], [0, -0.4]].map(([x, y]) => V(0, 0, -1).applyEuler(new THREE.Euler(pitch + y, yaw + x, 0, 'YXZ'))), ahead = ways[0].clone().setY(0).normalize(); if (mark?.hp) for (const p of mark.parts ?? []) if (p[4] || /Spine/.test(p[5])) { const d = V(p[0], p[1], p[2]).sub(eyeAt).normalize(); if (d.clone().setY(0).normalize().dot(ahead) > 0.75) ways.push(d); } // whoever it was meant for, ducking or a step aside
    for (const d of ways) { const man = squad?.contact(eyeAt, d, Math.min(b.reach, range.cast(eyeAt, d, 2)?.t ?? 2)) ?? (d === ways[ways.length - 1] ? squad?.touching(mark, eyeAt, ahead) : null); if (!man) continue; const unaware = !man.agent.active; squad.tag(man, kind, b.force * (unaware ? 1.8 : 1) * (kind === 'fist' && fists.kind === 'butt' ? guns.kitOf(Math.max(0, trigger.live)).blow ?? 1 : 1)); if (unaware) moment('Never saw it coming'); fists.stop = 0.045 + 0.03 * b.force; const n = man.head ? 10 : 7; points += n; streak++; trigger.hit = 0.2; $('#last').textContent = `+${n}`; pad.kick(0.35 + 0.3 * b.jolt); feel.jolt = 0.04 * b.jolt; return true; } return false; };
  // The edge arrives: someone, or a wall, which rings and keeps a line of scratches.
  const slash = () => { const { b, high } = cut; cut = null; if (land(b, 'blade')) return; const d = V(0, 0, -1).applyEuler(new THREE.Euler(view === 3 ? 0 : look.pitch, look.yaw, 0, 'YXZ')), h = range.cast(eyeAt, d, b.reach); if (!h) return; const across = V(0, 1, 0).cross(h.n); if (across.lengthSq() < 0.01) across.set(1, 0, 0); across.normalize(); const up = h.n.clone().cross(across), l = high ? 0.9 : 0.25; for (let i = -4; i <= 4; i++) range.mark({ ...h, p: h.p.clone().addScaledVector(across, i * 0.018).addScaledVector(up, i * 0.018 * l) }, 0.3); fx.spray(h); breakables.strike(h, d, 'blade'); feel.jolt = 0.012; pad.kick(0.3); };

  function camUpdate(dt, z) {
    if (view === 3) { U.first.value = lens.near.value = 0; lens.run.value.set(0, 0, 0, 0); above.place(camera, player, eyeAt, { yaw: look.yaw + trigger.yaw, pitch: look.pitch + trigger.pitch + trigger.recoil }, !free && !picking && !drills.open, { f: trigger, kit: guns.kitOf(Math.max(0, trigger.live)), quake: feel.quake || 0, knife: blade(trigger.live), dt }); blendView = 1; return; }
    const b = feel.view(trigger, fists);
    const fov = 57 * (1 - z * guns.kitOf(Math.max(0, trigger.live))[8] + 0.078 * trigger.run + b.wide); over = damp(over, view === 2 ? 1 : 0, 16, dt); blendView = damp(blendView, first ? 0 : 1, 13, dt); if (blendView < 0.004) blendView = 0;
    const w = player.walk, roll = (w.phase === 'air' ? Math.sin(Math.PI * player.arc) : 0) * (0.05 + 0.2 * Math.abs(w.bank)) * (w.bank < 0 ? 1 : -1) - 0.085 * w.glide;
    const c = hold.cam, k = 1 - 0.45 * blendView; camera.quaternion.setFromEuler(new THREE.Euler(look.pitch + trigger.pitch + trigger.recoil + c.pitch * k + b.pitch + knife.head.pitch + tricks.head.pitch * k, look.yaw + trigger.yaw + c.yaw * k + knife.head.yaw, knife.head.roll + (roll + (free ? 0 : c.roll)) * k * (1 - blendView * 0.6) + b.roll + tricks.head.roll * k - (air.tip.x * Math.cos(look.yaw) - air.tip.z * Math.sin(look.yaw)) * air.on * 0.3 + poise.lean * poise.on * (Math.sin(look.yaw) * poise.axis[0] - 0 + Math.cos(look.yaw) * -poise.axis[1]) * 0.22, 'YXZ'));
    const s = Math.sin(look.yaw), co = Math.cos(look.yaw); camera.position.copy(eyeAt).add(V(co * b.side - s * b.ahead, b.up, -s * b.side - co * b.ahead)); lens.run.value.set(feel.rush, feel.bank, feel.drive, feel.surge);
    if (blendView) { // over the right shoulder, pulled in where there is a wall
      const off = V(0.46 - 0.085 * over, 0.1 - 0.05 * z + 0.045 * over, 2.05 - 0.95 * z + (0.29 * feel.flow + 0.19 * trigger.move) * (1 - z) - over * (1.16 - 0.73 * z + 0.22 * feel.flow * (1 - z))).applyQuaternion(camera.quaternion).multiplyScalar(blendView), d = off.length(), h = range.cast(eyeAt, off.clone().normalize(), d + 0.2);
      camera.position.addScaledVector(off, h ? Math.max(0.1, h.t - 0.2) / d : 1); camera.position.y = Math.max(0.12, camera.position.y);
    }
    U.first.value = blendView < 0.12 ? 1 : 0; lens.near.value = free ? 0 : clamp((z - 0.35) * 1.6, 0, 1) * (1 - blendView); camera.fov = fov; camera.updateProjectionMatrix();
  }

  let ms = 16, wheelAt = 0, calm = 0; const still = asked.has('still');
  function frame(dt) {
    now += dt; const I = input, menu = drills.open ? drills.box : picking ? $('#pick') : studio.on ? $('#studio') : !playing && window.ready ? $('#start') : null;
    const real = dt / (mods?.scale || 1); if (pad.step(real, menu, { parkour: player.parkour, fight: !!squad?.live, rope: !!rope.at, endless: !!range.endless })) { if (drills.open) drills.toggle(false); else if (picking) pick(false); else if (playing) I.hit.add('KeyO'); }
    if (!playing && window.ready && pad.active && (I.pressed('Tab') || (pad.fresh & 1 && !$('#start').contains(document.activeElement)))) { I.hit.delete('Tab'); begin(); } if (pad.device?.id !== plugged) { plugged = pad.device?.id; document.body.classList.toggle('plugged', !!plugged); if (playing) moment(plugged ? 'Controller connected' : 'Controller gone'); if (plugged) { pad.write($('#sticks')); if (!playing) status(`Press ${pad.names[0]} or click to play`); } else if (rush) rush = false; }
    if (I.pressed('PadLayer') && playing) { const n = (layer + 1) % 6; studio.on ? studio.show(n) : setLayer(n); }
    if (I.pressed('KeyO') && playing && !drills.open) { studio.toggle(!studio.on); if (studio.on) { document.exitPointerLock?.(); pick(false); studio.show(layer || 1); $('#hud').style.display = 'none'; lab.toggle(false); } else { body.setLayer(layer); $('#hud').style.display = ''; grab(); } }
    if (I.pressed('Tab') && !studio.on && playing) { pick(!picking); if (picking) pad.write(); }
    if (playing && I.pressed('KeyM') && !studio.on) { pick(false); lab.toggle(false); drills.toggle(); if (drills.open) document.exitPointerLock?.(); else grab(); }
    if (playing && I.pressed('KeyN') && !studio.on && !drills.open) lab.toggle(); if (drills.open) drills.keys(I); if (drills.open && I.pressed('Escape')) drills.toggle(false);
    if (I.pressed('KeyV') && !studio.on && !picking && !drills.open) { setView(view + 1); say('ping', 0.08, 0.8 + 0.09 * view); }
    if (playing && !studio.on && I.pressed('KeyH')) free = !free;
    if (playing && !studio.on && !free && !picking && I.pressed('KeyB') && trigger.select()) { hold.nudge(); chosen = 1.2; }
    chosen = Math.max(0, chosen - dt); guns.dial = damp(guns.dial ?? Math.PI / 2, trigger.auto() ? Math.PI : Math.PI / 2, 26, dt);
    if (playing && I.pressed('KeyG')) body.wearGloves(gloves = !gloves);
    if (playing && I.pressed('KeyZ')) stroll = !stroll;
    for (let i = 0; i < 6; i++) if (I.pressed('Digit' + (i + 1))) studio.on ? studio.show(i) : setLayer(i);
    const live = playing && !picking && !studio.on && !drills.open, top = view === 3 && !studio.on, turn = (I.locked || live) && !top;
    if (turn && !studio.on) { const s = 0.0021 * (1 - trigger.zoom * guns.kitOf(Math.max(0, trigger.live))[8] * 0.93); look.yaw -= I.mx * s; look.pitch = clamp(look.pitch - I.my * s, -1.45, 1.45);
      if (live && pad.active) { const [a, b] = pad.look(real, Math.max(trigger.zoom, I.held('KeyJ') ? 1 : 0), guns.kitOf(Math.max(0, trigger.live))[8]); look.yaw += a; look.pitch = clamp(look.pitch + b, -1.45, 1.45); } }
    if (studio.on && pad.active) { studio.yaw -= pad.rx * dt * 2.6; studio.tilt = clamp(studio.tilt + pad.ry * dt * 1.8, -0.5, 1.2); const b = (i) => (pad.old >> i) & 1; studio.far *= Math.exp(dt * 1.25 * (b(6) - b(7))); if (b(2) !== b(3)) { studio.slice.value = clamp(Number(studio.slice.value) + (b(3) - b(2)) * Math.max(1, dt * 65), 0, 100); studio.slice.oninput(); } } // triggers zoom, X and Y slice
    const can = (x) => live && x, ahead = live ? clamp(I.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) + pad.forward, -1, 1) : 0, across = live ? clamp(I.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + pad.right, -1, 1) : 0;
    const flee = top && !free && live && (always || rush || I.held('ShiftLeft')) && Math.hypot(ahead, across) > 0.3 && !I.held('Mouse0', 'Mouse2', 'KeyJ') ? Math.atan2(-across, ahead) : null, north = top ? above.steer(dt, look, player, eyeAt, trigger, live, flee) : 0, forward = ahead * Math.cos(north) - across * Math.sin(north), right = across * Math.cos(north) + ahead * Math.sin(north); // from above, up is always up
    let change = can(I.pressed('KeyE')) ? 1 : can(I.pressed('KeyQ')) ? -1 : 0; if (live && I.wheel && now > wheelAt) { change = Math.sign(I.wheel); wheelAt = now + 0.105; } if (change && !free) mods.arsenal.next(change);
    const wake = free && can(I.pressed('KeyR')) && trigger.live >= 0; if (change || wake) free = false;
    let push = false; if (can(I.pressed('PadRun'))) { push = !rush || now - rushed < 0.4; rush = push; rushed = now; } if (rush || pad.set.run) { idle = pad.active && live && Math.hypot(ahead, across) > 0.45 ? 0 : idle + real; if (pad.set.run && pad.active && !idle && !stroll) rush = true; else if (idle > 0.25) rush = false; } // the stick's sprint ends with the stick
    if (can(I.pressed('CapsLock'))) { always = !always; say('click', 0.23, always ? 1.25 : 0.85); } if (can(I.pressed('ShiftLeft'))) always = false;
    const swinging = can(I.pressed('KeyK', 'Mouse1') || (free && I.pressed('Mouse0'))); if (swinging) punched = 0; punched += dt; fists.step(dt, { swing: swinging, free, live, busy: trigger.load > 0, long: hold.kind !== 'pistol' && !guns.now?.info.clips.left, stand: player.ground && player.walk.low < 0.4 }, say, land, swingAt);
    const raised = free && !studio.on && !rope.at && poise.on < 0.3 && !tricks.act && tricks.on < 0.4 && player.walk.floorPose < 0.3 && (first || punched < 4 || fists.crack < 1.05), quiet = fists.t < 0.4 || wake || tricks.put, sprint = can(always || rush || I.held('ShiftLeft')), aiming = can(I.held('Mouse2', 'KeyJ')) && !quiet;
    above.help = pad.active && assist.set.mode !== 2 ? assist.set.strength / 4 : 0; assist.step(dt, look, live && !top && !free && (pad.active || I.held('KeyJ')) && !change && !climb.live && !rope.at && !tricks.act, (I.held('KeyJ') || (pad.active && I.held('Mouse2'))) && !(trigger.load > 0), camera.position, eyeAt, first);
    const loose = free && !first && !raised, go = loose ? Math.hypot(forward, right) : forward; // third person with hands free: she goes, and turns, whichever way the keys point
    const dash = push || can(I.pressed('ShiftLeft')) || (always && can(I.pressed('CapsLock')));
    if (free) trigger.rest(dt, { sprint, forward: go, aim: false, dash }, player);
    if (!free || trigger.live < 0) trigger.step(dt, { fire: !quiet && can(I.held('Mouse0')), press: !quiet && can(I.pressed('Mouse0')), stab: !quiet && can(I.pressed('Mouse2', 'KeyJ')), aim: aiming, reload: !quiet && can(I.pressed('KeyR')), inspect: !quiet && can(I.pressed('KeyI') || !player.parkour && I.pressed('KeyF')), sprint, dash, forward }, player); player.sprinting = trigger.run > 0.5; player.high = trigger.high * trigger.run;
    rope.step(dt, { press: player.parkour && can(I.pressed('KeyF', 'Mouse3', 'Mouse4')) && view !== 3, hold: can(I.held('KeyF', 'Mouse3', 'Mouse4')), can: player.parkour && live && view !== 3 }, eyeAt, V(0, 0, -1).applyEuler(new THREE.Euler(look.pitch, look.yaw, 0, 'YXZ')), player); panes.meet(player, dt); if (live && I.pressed('KeyU')) route.toggle(player);
    player.step(dt, { reel: can(I.held('ShiftLeft')), free: loose, stroll, forward, right, yaw: look.yaw, jump: can(I.pressed('Space')), jumpUp: I.released('Space'), hold: can(I.held('Space')), gun: !free && trigger.live >= 0 && !blade(trigger.live), first, crouch: can(I.pressed('KeyC', 'ControlLeft')), low: can(I.held('KeyC', 'ControlLeft')), dive: can(I.pressed('KeyX')), prone: can(I.held('KeyX')) }, trigger, say, (kind) => { fx.scuff(kind, player); if (kind === 'land') { feel.jolt = -0.035; pad.kick(0.8); } }); if (climb.view !== null) { if (first) { const d = Math.atan2(Math.sin(climb.view - look.yaw), Math.cos(climb.view - look.yaw)); look.yaw += d * (1 - Math.exp(-dt * 9)); } if (!first || !climb.hop) climb.view = null; } air.step(dt, player, rope, !!tricks.act || !!tricks.live); if (range.rescue?.(player)) { rope.drop(); tricks.stop(player); air.stop(); body.eyeRel = null; moment('Back on the roof'); } feel.step(dt, player, trigger, look, first && !studio.on, say);

    const boxing = raised && fists.crack >= 1.05 && player.walk.low < 0.4 && player.ground; body.seen = first; const wield = !free && !studio.on && trigger.live >= 0 && blade(trigger.live), looking = trigger.check > 0 || trigger.draw > 0, pace = Math.hypot(player.v[0], player.v[2]), stance = wield && !first && !looking && trigger.run < 0.25 && pace < 4.4 && player.walk.floorPose < 0.3 && player.walk.low < 0.5 && player.ground; strikes.home = wield ? 'stance' : 'guard';
    strikes.step(dt, boxing || stance, clamp(1.25 - Math.hypot(player.v[0], player.v[2]) * (player.rush > 0 ? 0 : 0.9), 0, 1), fists.stop > 0); fists.own = first ? 0 : strikes.on;
    barrel.turn(dt, !first && view !== 3 && !studio.on && !free && trigger.live >= 0 && !blade(trigger.live) && trigger.run < 0.3 && trigger.load <= 0 && player.walk.dive <= 0, camera.position, V(0, 0, -1).applyEuler(new THREE.Euler(look.pitch, look.yaw, 0, 'YXZ')), camera.position.distanceTo(eyeAt), guns.now && guns.muzzle(false), look, trigger.age > 0.45 ? guns.along : null);
    const w = player.walk, aim = { yaw: look.yaw + trigger.yaw + barrel.yaw, pitch: look.pitch + trigger.pitch + trigger.recoil + barrel.pitch };
    body.move(dt, player, look, !loose || trigger.zoom > 0.1); body.aim(dt, aim, { run: trigger.run, low: w.low, floorPose: w.floorPose, sit: w.glide, dip: w.dip, back: player.back, high: trigger.high || 0, tired: 1 - trigger.breath, box: raised || (wield && (first || stance || looking)), own: wield && !first ? strikes.on : fists.own, twist: wield ? (first ? knife.twist : 0) : free ? 0 : (fists.kind === 'butt' ? -0.25 * fists.coil + 0.75 * fists.jab : 0.5 * fists.jab - 0.2 * fists.coil), zoom: trigger.zoom, armed: studio.on || free || wield ? 0 : 1, studio: studio.on, pace: Math.min(1, Math.hypot(player.v[0], player.v[2]) / 6) });
    // The view rides on the body's own eyes, with the small jolts of each stride taken out.
    const k = V(...player.p), rel = body.eyePos.clone().sub(k); if (!first && tricks.on) rel.lerp(V(0, 1.5, 0), tricks.on); body.eyeRel = body.eyeRel ? body.eyeRel.lerp(rel, 1 - Math.exp(-dt * (trigger.zoom > 0.5 ? 9 : first && tricks.act ? 22 : 14))) : rel; eyeAt.copy(body.eyeRel).add(k); if (first && !studio.on) feel.eye(eyeAt, body.eyeRel, player, trigger.zoom);
    body.eye.setPosition(first || !tricks.on ? eyeAt : eyeAt.clone().lerp(body.eyePos, tricks.on));
    const edge = trigger.live >= 0 && blade(trigger.live), up = edge ? 1 : body.armed; knife.step(dt, trigger, { up: wield && guns.now?.i === trigger.live, first, held: fists.stop > 0, run: trigger.run, phase: trigger.phase, move: trigger.move, calm: !I.mx && !I.my && first }); guns.root.visible = !studio.on && (edge ? knife.on > 0.05 : up > 0.12 || holster.t > 0 || stowed());
    if (guns.now && trigger.live >= 0) {
      const i = trigger.live; if (i !== hold.gun) { hold.equip(i); voice.equip(i, hold.kind, !!guns.kitOf(i).quiet); fx.equip(extra[i], hold.kind); }
      hold.frame(dt, { look: aim, zoom: trigger.zoom, tired: 1 - trigger.breath, trigger, walk: w, player, clip: frame.clip, at: frame.at });
      const p = framing.frame({ i, info: guns.rack[i], kit: guns.kitOf(i), f: trigger, walk: w, hold: hold.out, pose: POSE[hold.kind], glass: guns.now.i === i && guns.attach?.aim(guns.now, tilt), first: first && !studio.on, pull: body.pull }, dt, now); frame.clip = p.clip; frame.at = p.at;
      guns.release = feel.gun(p, dt, { f: trigger, fists, pistol: hold.kind === 'pistol', pair: !!guns.rack[i].clips.left, first, ready: body.driveRun || 0, live: !free && !studio.on, wall: tricks.act ? 0 : barrel.tight(eyeAt, aim, hold.kind, !first) }); guns.release = Math.max(guns.release, tricks.left);
      if (playing && !free) { const secs = guns.rack[i].clips[p.clip]?.[2]; voice.follow(p.clip, p.at, secs, p.clip === 'lookat01' ? 1 : trigger.load > 0 ? secs / trigger.reloadTime : 1.2); if ((trigger.zoom > 0.08) !== frame.aimed) voice.aim(frame.aimed = trigger.zoom > 0.08); if (trigger.lastStep !== frame.stepped) { frame.stepped = trigger.lastStep; if (trigger.run > 0.3) voice.rattle(trigger.run); } }
      if (cut && (cut.t -= dt) <= 0) { if (blade(i) && !free) slash(); else cut = null; }
      if (edge) { if (guns.now.i === i) { const o = hold.out; body.taken = guns.now; body.pull = 0; guns.release = 0; guns.animate('idle', 0, 1); guns.place(body.eye, { x: o.x, y: o.y, z: o.z, roll: o.roll, pitch: o.pitch, yaw: o.yaw }, 0); knife.reach = damp(knife.reach ?? 1, (first || looking) && !(tricks.put || tricks.act) ? 1 : 0, tricks.act ? 22 : 12, dt); knife.pose(body, guns, knife.reach); } } else {
      { const l = tricks.left * (1 - trigger.zoom); p.y -= 2.4 * l; p.pitch += (first ? 0.24 : 0.5) * l; p.roll += 0.14 * l; } // carried in one hand
      p.y -= (1 - up) * 15; p.roll -= (1 - up) * 0.5; p.pitch -= (1 - up) * 0.7; // put away, or brought up
      if (guns.now.i === i && body.taken !== guns.now) { body.taken = guns.now; body.settle(guns, p); }
      const most = guns.now.frames && trigger.load > 0 ? body.rested : trigger.draw > 0 || trigger.wait > 0.1 && trigger.age > 7 ? Math.min(0.42, body.rested + 0.03) : trigger.load > 0 || trigger.check > 0 ? Math.min(0.42, body.pull + 2.2 * dt) : 0.42; // a hand gone to the belt brings the gun in, but not at once
      if (trigger.load > 0 && !trigger.shell && !guns.now.frames && body.armed > 0.02) body.foresee(guns, p, trigger.load, trigger.reloadTime, dt);
      guns.drive(dt, trigger.age < Math.max(0.12, guns.kit[i][3] * 1.6) && trigger.left > 0); guns.animate(p.clip, p.at, p.blend, dt); guns.settle(dt); guns.place(body.eye, p, body.pull);
      for (let k = 0; k < 7 && body.reach(guns, k ? 0 : dt, most) > 0.001; k++) guns.place(body.eye, p, body.pull);
      if (studio.on) holster.away(); else holster.step(dt, guns, body, { on: stowed(), pistol: hold.kind === 'pistol', quick: tricks.put, floor: player.ground ? player.p[1] : undefined }); if (holster.t) guns.release = Math.max(guns.release, Math.min(1, holster.t * 4));
      body.join(guns); body.grip(guns); }
      heat.value += (clamp(fx.hot * 1.7 - 0.75, 0, 0.8) - heat.value) * (1 - Math.exp(-dt * 2));
      { const m = heat.value > 0.02 && !studio.on && guns.muzzle(false); lens.haze.value = m ? Math.min(1, heat.value * 1.6) : 0; if (m) { const p = m.clone().project(camera); lens.muzzle.value.set(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); if (p.z > 1) lens.haze.value = 0; } }
    }
    { const open = !studio.on && (free || trigger.live < 0 || body.armed < 0.05); if (!tricks.act && !rope.at) { poise.hands(body, open); air.hands(body, open); } tricks.hands(body, player); rope.hands(body, eyeAt, open); } if (!studio.on) { fists.pose(body, player, aim, raised, free, dt, trigger.phase, clamp(trigger.run, 0, 1)); if (free) strikes.land(body, goalOf()); }
    const thick = squad ? squad.step(dt, eyeAt, look.yaw, !playing || studio.on || picking || drills.open, camera) : 0; if (!picking && !drills.open) clouds.step(dt, [[eyeAt.x, eyeAt.y - 0.62, eyeAt.z], ...(squad?.bodies ?? [])]); rockets.step(dt); fuel.step(dt, eyeAt); panes.step(dt, eyeAt); route.step(dt, player); rope.show(camera); hum(playing && !lab.open && range.traffic ? clamp(1.25 - range.traffic.near / 45, 0, 1) * 0.5 : 0, range.endless ? clamp((Math.hypot(...player.v) - 9) / 12, 0, 0.6) + 0.06 : 0); breakables.step(dt, player.p, squad); if (live && I.pressed('KeyT') && (!squad || squad.throwSmoke())) rockets.toss(eyeAt, V(0, 0, -1).applyEuler(new THREE.Euler(clamp(look.pitch, -1.2, 0.6), look.yaw, 0, 'YXZ'))); if (squad && live && I.pressed('KeyY')) squad.throwDecoy();
    if (studio.on) { studio.step(dt, I); above.clear(); lens.run.value.x = 0; } else camUpdate(dt, trigger.zoom); camera.updateMatrixWorld(); knife.trail(dt, body.eye, playing && !studio.on); guns.attach?.look(guns.now, camera, trigger.zoom, first && !studio.on); beam(); sight.step(dt, view === 3 && !studio.on, eyeAt, squad); squad?.draw(dt, camera, !studio.on); told?.step(camera, { show: playing && !studio.on, top, thick }); lab.step();
    range.step(dt, now, k, blendView > 0.5 ? k.clone().add(V(0, 0.95, 0)) : eyeAt.clone().add(V(-Math.sin(look.yaw), -0.22, -Math.cos(look.yaw)).multiplyScalar(0.55))); fx.step(dt, camera, studio.on ? null : guns.muzzle(guns.now?.info.clips.left && trigger.left % 2 === 1), guns.along, (x, z, y) => player.floorAt(x, z, y));
    if (!picking && !drills.open && !studio.on) blood.step(dt, player, body); if (view !== 3) $('#hit').style.left = $('#hit').style.top = ''; calm = trigger.age > 1.2 && trigger.zoom < 0.05 && trigger.load <= 0 && !I.mx && !I.my ? calm + dt : 0; if (calm > 0.5 || still) guns.warm(); mods?.step(dt, live); spot.step(dt, camera, eyeAt, playing && !studio.on && !picking && !drills.open && view !== 3); hud(dt); I.flush();
  }

  function beam() {
    const e = guns.now?.att?.laser, on = e?.tip && guns.root.visible && !free && body.armed > 0.9 && trigger.live === guns.now.i; if (!on) return laser.step(false); const d = V(0, 0, -1).applyEuler(new THREE.Euler(look.pitch + trigger.pitch + trigger.recoil, look.yaw + trigger.yaw, 0, 'YXZ')), h = range.cast(eyeAt, d, 80);
    laser.step(true, e.does.beam, e.tip.clone().applyMatrix4(guns.now.bones[e.bone].matrix).applyMatrix4(guns.root.matrixWorld), guns.along, h ? h.p : eyeAt.clone().addScaledVector(d, 80), camera.position, (o, r) => { const w = range.cast(o, r, 60), m = squad?.contact(o, r, w?.t ?? 60); return m ? { t: m.t, n: r.clone().negate() } : w; });
  }

  // The few buttons that matter right now, by the names printed on them.
  const hints = () => { const n = pad.names, l = rope.at ? [[4, 'let go'], [5, 'reel in'], [0, 'jump off']] : climb.live ? [[0, 'leap, or up'], [1, 'let go']] : [...(player.parkour ? [[4, 'grapple']] : []), [11, 'punch'], [3, 'next gun, hold: hands or gun'], [12, 'view'], [9, 'guns and every button']]; return l.map(([i, t]) => `${n[i]}: ${t}`).join(', '); };
  function hud(dt) {
    { const e = $('#stop'), p = view !== 3 && !first && !free && barrel.stop?.clone().project(camera), on = p && p.z < 1; e.style.opacity = on ? 1 : 0; if (on) e.style.transform = `translate(${((p.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((0.5 - p.y * 0.5) * innerHeight).toFixed(1)}px)`; }
    const g = guns.kitOf(Math.max(0, trigger.live)), gap = 5 + 46 * (0.002 + 0.011 * trigger.move + 0.014 * trigger.spread) * 14, [t, b, l, r] = $('#cross').children;
    t.style.top = -gap - 9 + 'px'; b.style.top = gap + 'px'; l.style.left = -gap - 9 + 'px'; r.style.left = gap + 'px'; $('#ammo').style.visibility = free ? 'hidden' : ''; $('#cross').style.opacity = free ? 0 : view === 3 ? 0 : (first ? 1 - trigger.zoom * 3 : 1) * (trigger.run > 0.5 ? 0 : 1); $('#hit').style.opacity = clamp(trigger.hit * 8, 0, 1); $('#breath').style.opacity = trigger.breath < 0.995 ? 1 : 0; $('#breath i').style.transform = `scaleX(${trigger.breath.toFixed(3)})`; $('#breath').classList.toggle('low', !trigger.tac && trigger.breath < 0.22);
    if (blade(trigger.live)) { $('#ammo b').textContent = $('#ammo small').textContent = ''; } else $('#ammo b').textContent = trigger.load > 0 && !trigger.shell ? 'Reloading' : trigger.left; if (!blade(trigger.live)) $('#ammo small').textContent = trigger.load > 0 && !trigger.shell ? '' : `/ ${g[2]}`; $('#gun').textContent = g[0]; { const k = trigger.live, on = !free && k >= 0 && selective(k, guns.kit), auto = trigger.auto(k), e = $('#fire'), text = on ? (auto ? 'AUTO' : 'SEMI') : ''; if (e.dataset.mode !== text + pad.active) { e.dataset.mode = text + pad.active; e.innerHTML = on ? `${'<i></i>'.repeat(auto ? 3 : 1)}${text}<u>${pad.active ? pad.names[13] : 'B'}</u>` : ''; } e.classList.toggle('lit', chosen > 0); } $('#score b').textContent = points;
    $('#view').textContent = `${VIEWS[view]}${free ? ', hands free' : ''}${stroll ? ', walking' : ''}${layer ? `, ${LAYERS[layer].toLowerCase()}` : ''}`; $('#keys').textContent = squad?.live ? '' : pad.active ? hints() : 'V: view, H: hands or gun, K: punch, N: training lab, M: drill records, O: studio, Tab: guns';
    ms += (dt * 1000 - ms) * 0.05; const mm = body.mm; $('#perf').textContent = `${Math.round(1000 / ms)} fps\nmotion frame ${mm.frameIndex}\n${mm.gpu ? `GPU search ${mm.gpu.ms.toFixed(1)} ms` : 'CPU search'}`;
  }

  // Slower graphics get a lower resolution instead of a lower frame rate, and it comes back after six smooth seconds.
  let last = performance.now(), slow = 0, fast = 0, auto = !asked.has('scale') && !asked.has('still');
  const G = { blood, knife, sight, clouds, rockets, bench, laser, THREE, lens, occ, smooth, renderer, scene, camera, body, guns, player, range, trigger, look, studio, hold, voice, squad, feel, fists, strikes, pad, assist, above, lab, drills, setView, get view() { return view; }, get gloves() { return gloves; }, set gloves(v) { body.wearGloves(gloves = v); }, input, fx, frame, begin, setLayer, get first() { return first; }, get free() { return free; }, set free(v) { free = v; }, set stroll(v) { stroll = v; }, set first(v) { setView(v ? 0 : 1, true); }, render: () => pipeline.render(), eyeAt };
  G.tricks = tricks; Object.assign(G, { panes, fuel, rope, route, holster, air, climb, poise }); G.tune = tune; G.barrel = barrel; G.spot = spot; window.G = G; mods = G.mods = new Mods(G); mods.choose = (id) => { free = false; mods.arsenal.equip(id); pick(false); grab(); }; mods.panel($('#pick')); range.told = (b) => { blood.moved(b); breakables.moved(b); }; breakables.broke = (b) => mods.broke(b); const ready = breakables.begin().catch((e) => console.warn('physics', e)); G.breakables = breakables; const boom = rockets.boom.bind(rockets); rockets.boom = (p, n, size, ...o) => { boom(p, n, size, ...o); breakables.blast(p, size); panes.blast(p, size * 1.6); fuel.blast(p, size); mods.emit('explosion', { x: p.x, y: p.y, z: p.z, size }); };
  if (squad) { squad.toll = (n, r) => mods.filter('hurt', n, { who: r.name }); squad.struck = (h, kind, r) => { const d = { who: r.name, kind, head: !!h.head, health: r.hp, x: h.p.x, y: h.p.y, z: h.p.z }; mods.emit('hit', d); if (!r.hp) mods.emit('kill', d); }; }
  if (!asked.has('nomods') && (!asked.has('still') || asked.has('mods'))) mods.begin().catch((e) => console.warn('mods', e));
  if (asked.has('still')) { // tests step the game by hand
    await ready;
    for (let i = 0; i < 5; i++) frame(1 / 60); fx.warm(true); blood.warm(true); pipeline.render(); fx.warm(false); blood.warm(false); await renderer.backend.device.queue.onSubmittedWorkDone();
  } else {
    let done = 0; // every view once, so nothing stalls during play
    for (let i = 0; i < 400 && trigger.live < 0; i++) { frame(1 / 60); await new Promise((r) => setTimeout(r, 15)); }
    for (const [v, i] of [[true, 0], [false, 0], [false, 1], [false, 2], [false, 3], [false, 5]]) { status(`Preparing shaders, ${++done} of 6`); { const [x, y, z] = player.p; if (squad) squad.smoke.add([0, 0, -6]); else clouds.add([x, y, z - 6]); clouds.add([x + 2, y, z - 6], { kind: 1 }); for (let k = 0; k < 8; k++) clouds.step(0.06); } await new Promise((r) => setTimeout(r, 30)); G.first = v; setLayer(i); frame(1 / 60); fx.warm(true); blood.warm(true); lens.near.value = 1; pipeline.render(); fx.warm(false); blood.warm(false); await new Promise((r) => setTimeout(r, 0)); }
    squad?.reset(); clouds.clear();
    setView(Math.max(0, NAMED.indexOf(asked.get('view'))), true); setLayer(0); trigger.age = 8; await renderer.backend.device.queue.onSubmittedWorkDone(); last = performance.now(); renderer.setAnimationLoop(() => { const t = performance.now(), raw = (t - last) / 1000; last = t; frame(Math.min(raw, 0.05) * mods.scale); pipeline.render();
    if (auto && playing && !document.hidden) { slow = raw > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 50 && scale > 0.5) { scale = Math.max(0.5, scale - 0.125); slow = 0; size(); } fast = raw < 1 / 52 ? fast + 1 : 0; if (fast > 360 && scale < 1) { scale = Math.min(1, scale + 0.125); fast = slow = 0; size(); } } }); }
  status(pad.device ? `Press ${pad.names[0]} or click to play` : 'Click to play'); $('#start').onclick = (e) => { if (!e.target.closest('a')) begin(); }; $(`#start nav a[href="${range.endless ? '/?map=rooftops' : '/'}"]`).className = 'now'; window.ready = true;
}
start().catch((e) => { console.error(e); status(e.message); });
