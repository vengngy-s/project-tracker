import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  // `npm run demo` only: send Appwrite calls to the in-memory demo backend.
  server: mode === 'demo' ? { proxy: { '/v1': 'http://127.0.0.1:4100' } } : undefined,
}));
