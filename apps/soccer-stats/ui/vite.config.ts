/// <reference types='vitest' />
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';

import { proxyFor, slowUploads } from './proxy';

const rootPackage = JSON.parse(
  readFileSync(join(__dirname, '../../../package.json'), 'utf8'),
) as { version?: string };

function getGitSha(): string {
  if (process.env['VERCEL_GIT_COMMIT_SHA']) {
    return process.env['VERCEL_GIT_COMMIT_SHA'].slice(0, 7);
  }

  if (process.env['GITHUB_SHA']) {
    return process.env['GITHUB_SHA'].slice(0, 7);
  }

  try {
    return execSync('git rev-parse --short HEAD', {
      cwd: join(__dirname, '../../../'),
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'local';
  }
}

// Sends the app through the gateway; see serve-film
const film = process.env['VITE_FILM'] === 'true';
const proxyConfig = proxyFor(film);

/** The live API has no film yet, so the live app must not offer it. */
function refuseFilmInProduction(command: string, mode: string) {
  if (command !== 'build' || mode !== 'production') return;
  // As the app will see it: from the environment or a .env file
  if (loadEnv(mode, __dirname).VITE_FILM !== 'true') return;
  throw new Error(
    'VITE_FILM is on: a production build cannot include film, for the live ' +
      'API has none. Unset it, also in .env files.',
  );
}

const config = () => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/apps/soccer-stats',
  define: {
    __UI_VERSION__: JSON.stringify(rootPackage.version ?? '0.0.0'),
    __GIT_SHA__: JSON.stringify(getGitSha()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __APP_ENVIRONMENT__: JSON.stringify(process.env['NODE_ENV'] ?? 'unknown'),
  },
  server: {
    port: 4200,
    host: 'localhost',
    proxy: proxyConfig,
  },
  preview: {
    port: 4200,
    host: 'localhost',
    proxy: proxyConfig,
  },
  plugins: [
    react(),
    nxViteTsPaths(),
    nxCopyAssetsPlugin(['*.md']),
    ...(film ? [slowUploads()] : []),
  ],
  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [ nxViteTsPaths() ],
  // },
  build: {
    outDir: '../../../dist/apps/soccer-stats',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/apps/soccer-stats',
      provider: 'v8' as const,
    },
  },
});

export default defineConfig(({ command, mode }) => {
  refuseFilmInProduction(command, mode);
  return config();
});
