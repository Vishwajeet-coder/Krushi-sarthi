import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', watch: { ignored: ['**/.chrome-cdp-profile/**'] } },
  build: {
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'charts', test: /node_modules[\\/]recharts[\\/]/, priority: 20, includeDependenciesRecursively: false, minSize: 80000, maxSize: 400000 },
            { name: 'd3-vendor', test: /node_modules[\\/]d3-/, priority: 15, minSize: 80000, maxSize: 400000 },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/, priority: 10 },
            { name: 'router', test: /node_modules[\\/]react-router/, priority: 10 },
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|react-is|scheduler)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
});
