import { defineConfig } from 'vite';
export default defineConfig({ appType: 'mpa', server: { port: 5199, strictPort: true, watch: { ignored: ['**/mocap/**', '**/screenshots/**'] } }, build: { target: 'esnext' }, optimizeDeps: { include: ['three', 'three/webgpu', 'three/tsl'] } });
