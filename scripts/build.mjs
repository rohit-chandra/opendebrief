import { build } from 'esbuild';
import { cpSync } from 'node:fs';

const common = { bundle: true, sourcemap: true, target: 'node22', logLevel: 'info', outdir: 'dist' };
await Promise.all([
  build({ ...common, platform: 'node', entryPoints: { main: 'src/main/main.ts', preload: 'src/ui/preload.ts', readerPreload: 'src/reader/preload.ts', engine: 'src/engine/engine.ts', voices: 'src/voices/voices.ts', extract: 'src/model/extract.ts', assistants: 'src/assistants/server.ts' }, external: ['electron', 'sherpa-onnx-node', 'onnxruntime-node', '@ennuicastr/webrtcaec3.js'] }),
  // a module, because node-llama-cpp is one
  build({ ...common, platform: 'node', format: 'esm', outExtension: { '.js': '.mjs' }, entryPoints: { writer: 'src/minutes/writer.ts', answerer: 'src/ask/answerer.ts' }, external: ['node-llama-cpp'] }),
  build({ ...common, platform: 'browser', target: 'chrome140', entryPoints: { window: 'src/ui/window.ts', bar: 'src/ui/bar.ts', nudge: 'src/ui/nudge.ts', reader: 'src/reader/reader.ts' } }),
]);
for (const set of ['latin', 'latin-ext']) cpSync(`node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-${set}-wght-normal.woff2`, `dist/schibsted-${set}.woff2`);
