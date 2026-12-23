// Writes public/models/squad.bin, the squad's light bodies. The game must be running (npm start).  node tools/bake-squad.mjs
import { spawn } from 'node:child_process';
const c = spawn(process.execPath, ['test/browser.mjs', 'http://localhost:5199/?still&alone&bare&solo', 'test/out-', 'tools/squad-page.mjs', '110'], { stdio: 'inherit', env: { ...process.env, SLOT: 2 } }); c.on('close', (x) => process.exit(x));
