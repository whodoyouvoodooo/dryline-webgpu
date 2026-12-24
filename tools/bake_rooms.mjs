// Works out the light for liminal.html and keeps it in public/liminal/light.bin. Run it after changing src/liminal/world.js:
//   node tools/bake_rooms.mjs [passes]
import fs from 'node:fs'; import os from 'node:os'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { total, once, smooth, start } from '../src/liminal/bake.js'; import { KEY } from '../src/liminal/world.js'; import { DataUtils } from 'three';
if (!isMainThread) { start(workerData.n); for (let i = 0; i < workerData.passes; i++) once(); parentPort.postMessage(total); }
else {
  const passes = Number(process.argv[2] ?? 500), n = Math.max(1, Math.min(6, os.availableParallelism() - 4)), each = Math.ceil(passes / n), t = Date.now(); total.fill(0);
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { n: k, passes: each } }); w.on('message', (s) => { for (let i = 0; i < s.length; i++) total[i] += s[i]; ok(); }); w.on('error', no); })));
  const l = smooth(each * n), out = Buffer.alloc(4 + l.length * 2); out.writeUInt32LE(KEY, 0); for (let i = 0; i < l.length; i++) out.writeUInt16LE(DataUtils.toHalfFloat(Math.min(l[i], 6e4)), 4 + i * 2); fs.mkdirSync('public/liminal', { recursive: true }); fs.writeFileSync('public/liminal/light.bin', out); console.log(`${each * n} passes in ${((Date.now() - t) / 1000).toFixed(0)} s, ${(out.length / 1e6).toFixed(1)} MB`);
}
