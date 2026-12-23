import { boot } from '../test/boot.mjs';
export default async (a) => { const { run } = await boot(a); for (const id of process.env.GRIPS.split(',')) { const r = await run(`const {fitHolds}=await import('/tools/grips.js');return JSON.stringify(Object.entries(await fitHolds(G,['${id}']))[0])`); console.log(String(r).startsWith('ERROR') ? r : 'HOLD ' + r); } };
