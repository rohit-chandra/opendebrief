import { build } from 'esbuild';

const common = { bundle: true, sourcemap: true, target: 'node22', logLevel: 'info', outdir: 'dist' };
await Promise.all([
  build({ ...common, platform: 'node', entryPoints: { main: 'src/main/main.ts', preload: 'src/ui/preload.ts', engine: 'src/engine/engine.ts', extract: 'src/model/extract.ts' }, external: ['electron', 'sherpa-onnx-node', '@ennuicastr/webrtcaec3.js'] }),
  build({ ...common, platform: 'browser', target: 'chrome140', entryPoints: { window: 'src/ui/window.ts' } }),
]);
