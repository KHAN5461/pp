import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

// Ensure Vite and @vitejs/plugin-react always emit production jsx transforms
// even when invoked from a shell with NODE_ENV=development.
process.env.NODE_ENV = 'production';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

if (existsSync(dist)) {
  rmSync(dist, { recursive: true, force: true });
}
mkdirSync(dist, { recursive: true });
mkdirSync(resolve(dist, 'icons'), { recursive: true });

// 1. Build popup HTML + assets
await build({
  configFile: resolve(root, 'vite.config.ts'),
});

// 2. Build content script as self-contained IIFE (Shadow DOM + Tailwind CSS ?inline)
await build({
  configFile: false,
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: dist,
    emptyOutDir: false,
    lib: {
      entry: resolve(root, 'src/content/index.tsx'),
      name: 'MorphContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});

// 3. Build page-bridge.ts as pure zero-dependency IIFE for MAIN world injection
await build({
  configFile: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    lib: {
      entry: resolve(root, 'src/page-bridge.ts'),
      name: 'MorphPageBridge',
      formats: ['iife'],
      fileName: () => 'page-bridge.js',
    },
  },
});

// 4. Build background.ts service worker
await build({
  configFile: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    lib: {
      entry: resolve(root, 'src/background.ts'),
      name: 'MorphBackground',
      formats: ['es'],
      fileName: () => 'background.js',
    },
  },
});

// 5. Copy manifest.json and icons
copyFileSync(resolve(root, 'manifest.json'), resolve(dist, 'manifest.json'));
for (const size of [16, 48, 128]) {
  const iconFile = `icon-${size}.png`;
  const srcIcon = resolve(root, 'icons', iconFile);
  if (existsSync(srcIcon)) {
    copyFileSync(srcIcon, resolve(dist, 'icons', iconFile));
  }
}

console.log('Morph extension built successfully into dist/');
