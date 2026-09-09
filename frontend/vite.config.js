import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use environment target if defined (e.g., in Docker), otherwise default to local localhost:5000
const backendTarget = process.env.VITE_BACKEND_TARGET || process.env.BACKEND_URL || 'http://localhost:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
