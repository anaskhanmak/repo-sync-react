import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The built files are loaded from disk by Electron, so paths must be relative.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5179, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
