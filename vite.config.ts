import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig(async () => {
  const { default: tailwindcss } = await import('@tailwindcss/vite');
  return {
    plugins: [react(), tailwindcss()],
    base: './',
    root: path.resolve(__dirname, 'src/renderer'),
    build: {
      outDir: path.resolve(__dirname, 'dist'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          hub: path.resolve(__dirname, 'src/renderer/hub.html'),
          overlay: path.resolve(__dirname, 'src/renderer/overlay.html'),
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
