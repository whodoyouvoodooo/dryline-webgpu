// Start the game first (npm run dev), then: npm test
import { spawn } from 'node:child_process';
const T0 = Date.now(), url = 'http://localhost:5199/', go = (q, script, env) => new Promise((r) => { const p = spawn(process.execPath, ['test/browser.mjs', url + q, 'test/out-', script, '110'], { env: { ...process.env, ...env } }); let s = ''; p.stdout.on('data', (d) => (s += d)); p.stderr.on('data', (d) => (s += d)); p.on('close', () => { console.log(`${script} done after ${((Date.now() - T0) / 1000).toFixed(0)} s`); r(s); }); });
if (!(await fetch(url).catch(() => null))?.ok) { console.error('Nothing at ' + url + '. Run "npm run dev" first.'); process.exit(1); }
const out = [await go('', 'test/play.mjs')]; // alone, so the frame rate is real. `solo` leaves the squad out where it isn't needed
for (const two of [[0, 1], [2, 3]]) out.push(...(await Promise.all(two.map((PART, SLOT) => go('?still&alone&solo', 'test/guns.mjs', { PART, OF: 4, SLOT }))))); // a quarter each, two at a time
for (const two of [[['&solo', 'grips'], ['', 'squad']], [['&solo', 'legs'], ['', 'views']], [['&solo', 'hands'], ['&solo', 'moves']], [['', 'details'], ['', 'melee']]]) out.push(...(await Promise.all(two.map(([q, n], SLOT) => go('?still&alone' + q, `test/${n}.mjs`, { SLOT })))));
for (const two of [[0, 1], [2]]) out.push(...(await Promise.all(two.map((PART, SLOT) => go('?still&alone&solo', 'test/attachments.mjs', { PART, SLOT }))))); // a gun at a time with everything on
const all = out.join('\n').split('\n').filter((l) => !/^---|vite|powerPreference|AudioContext/.test(l)).join('\n'); console.log(all);
const loaded = [...all.matchAll(/^\{"guns":(\d+)/gm)].reduce((n, m) => n + Number(m[1]), 0), ok = loaded === 67 && all.includes('60/60') && ['legs', 'hands', 'grips', 'squad', 'views', 'moves', 'details', 'melee', 'attachments0', 'attachments1', 'attachments2'].every((n) => all.includes('PASS ' + n)) && !/did not load|idle miss|NaN|EXC|script error|TIME LIMIT/.test(all);
console.log(ok ? 'PASS' : 'FAIL', `(${loaded} of 67 guns)`); process.exit(ok ? 0 : 1);
