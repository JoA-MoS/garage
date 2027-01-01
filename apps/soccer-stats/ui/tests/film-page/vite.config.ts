import { join } from 'node:path';

import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { proxyFor, slowUploads } from '../../proxy';

/** For gateway/tests/film-page.browser.ts, which says where its APIs are. */
const { STATS_URL = '', VIDEO_URL = '', GATEWAY_URL = '' } = process.env;

export default defineConfig({
  root: __dirname,
  cacheDir: join(__dirname, '../../../../../node_modules/.vite/film-page-test'),
  define: {
    'import.meta.env.VITE_FILM': '"true"',
    // The test answers in place of Esri
    'import.meta.env.VITE_ESRI_KEY': '"made-up-key"',
  },
  plugins: [react(), nxViteTsPaths(), slowUploads()],
  css: { postcss: join(__dirname, '../..') },
  server: {
    host: 'localhost',
    strictPort: true,
    proxy: proxyFor(true, {
      stats: STATS_URL,
      video: VIDEO_URL,
      gateway: GATEWAY_URL,
    }),
  },
});
