import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// On GitHub Pages the site lives under /repository-name/. Everywhere else it is at the root.
const base = `${(process.env.BASE_PATH ?? '').replace(/\/+$/, '')}/`;

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(), tailwindcss(),
    {
      name: 'site-address', apply: 'build',
      closeBundle() {
        // The offline page can appear at any address, so its links must be complete.
        writeFileSync('dist/offline.html', readFileSync('public/offline.html', 'utf8').replaceAll('__BASE__', base));
        // GitHub Pages serves 404.html for addresses without a file. A copy of the app there makes links such as /projects work.
        copyFileSync('dist/index.html', 'dist/404.html');
      },
    },
  ],
  // `npm run demo` only: send Appwrite calls to the in-memory demo backend.
  server: mode === 'demo' ? { proxy: { '/v1': 'http://127.0.0.1:4100' } } : undefined,
}));
