import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// The mods folder: /mods/index.json lists what is in it, /mods/<mod>/<file> serves it, and a saved file reloads that mod while the game runs.
const ROOT = path.resolve('mods'), TYPES = { '.lua': 'text/plain; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const walk = (dir, base = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), `${base}${e.name}/`) : [base + e.name]));
const list = () => { try { return fs.readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, d.name, 'main.lua'))).map((d) => { let info = {}; try { info = JSON.parse(fs.readFileSync(path.join(ROOT, d.name, 'mod.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') info = { error: `mod.json: ${e.message}` }; } return { ...info, id: d.name, files: walk(path.join(ROOT, d.name)) }; }); } catch { return []; } };
const mods = {
  name: 'dryline-mods',
  configureServer(server) {
    fs.mkdirSync(ROOT, { recursive: true }); server.watcher.add(ROOT);
    for (const ev of ['change', 'add', 'unlink']) server.watcher.on(ev, (f) => { const r = path.relative(ROOT, f); if (!r.startsWith('..') && !path.isAbsolute(r)) server.ws.send({ type: 'custom', event: 'dryline:mod', data: { id: r.split(path.sep)[0] } }); });
    server.middlewares.use('/mods', (req, res, next) => {
      const url = decodeURIComponent(req.url.split('?')[0]); if (url === '/index.json') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(list())); }
      const f = path.resolve(ROOT, '.' + url), type = TYPES[path.extname(f).toLowerCase()]; if (!f.startsWith(ROOT + path.sep) || !type || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', type); res.setHeader('Cache-Control', 'no-cache'); fs.createReadStream(f).pipe(res);
    });
  },
  generateBundle() { for (const m of list()) for (const f of m.files) this.emitFile({ type: 'asset', fileName: `mods/${m.id}/${f}`, source: fs.readFileSync(path.join(ROOT, m.id, f)) }); this.emitFile({ type: 'asset', fileName: 'mods/index.json', source: JSON.stringify(list()) }); },
};
export default defineConfig({ appType: 'mpa', plugins: [mods], server: { port: 5199, strictPort: true, watch: { ignored: ['**/mocap/**', '**/screenshots/**', '**/test/out*'] } }, build: { target: 'esnext', rollupOptions: { input: ['index.html', 'liminal.html'].filter((f) => fs.existsSync(f)) } }, optimizeDeps: { include: ['three', 'three/webgpu', 'three/tsl'] } });
