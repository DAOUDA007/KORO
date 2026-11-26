import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Accessible depuis un téléphone sur le même réseau Wi-Fi
    host: true,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
