import { cpSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// MV3는 외부 코드 실행을 막으므로 MediaPipe WASM을 익스텐션에 넣는다.
const copyWasm = (): Plugin => ({
  name: 'copy-mediapipe-wasm',
  writeBundle() {
    for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
      cpSync(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `dist/wasm/${file}`);
    }
  },
});

// content script는 import를 쓸 수 없어서 파일 하나로 따로 묶는다.
export default defineConfig(({ mode }) =>
  mode === 'content' || mode === 'menu'
    ? {
        publicDir: false,
        build: {
          emptyOutDir: false,
          lib: { entry: `src/${mode}.ts`, formats: ['iife'], name: 'faceSlip', fileName: () => `${mode}.js` },
        },
      }
    : {
        plugins: [copyWasm()],
        build: {
          modulePreload: false,
          rollupOptions: {
            input: { options: 'options.html', offscreen: 'offscreen.html', background: 'src/background.ts' },
            output: { entryFileNames: '[name].js' },
          },
        },
      },
);
