import type { Plugin, ProxyOptions } from 'vite';

const LOCAL = {
  stats: 'http://localhost:3333',
  video: 'http://localhost:3334',
  gateway: 'http://localhost:3335',
};

/**
 * Where the requests of the local app go. Without film all go to the stats API,
 * as in the live app.
 */
export function proxyFor(
  film: boolean,
  { stats, video, gateway } = LOCAL,
): Record<string, ProxyOptions> {
  if (!film) return { '/api': proxyTo(stats, (url) => url) };
  // The first match counts
  return {
    '/api/graphql': proxyTo(gateway, withoutSecrets),
    '/api/film': proxyTo(video, withoutSecrets),
    '/api': proxyTo(stats, withoutSecrets),
  };
}

/**
 * Whoever has a link to film can open it, or send film to it. So neither its
 * signature nor what it leads to may get into a log.
 */
const withoutSecrets = (url: string) =>
  url.split('?')[0].replace(/^(\/api\/film\/[^/]*\/).*/i, '$1…');

const proxyTo = (
  target: string,
  forLog: (url: string) => string,
): ProxyOptions => ({
  target,
  secure: false,
  changeOrigin: true,
  ws: true, // Enable WebSocket proxying for GraphQL subscriptions
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq, req) => {
      const target = `${proxyReq.protocol}//${proxyReq.host}${forLog(proxyReq.path)}`;
      console.log(
        `[Proxy] ${req.method} ${forLog(req.url ?? '')} -> ${target}`,
      );
    });
    proxy.on('proxyRes', (proxyRes, req) => {
      console.log(
        `[Proxy] ${req.method} ${forLog(req.url ?? '')} <- ${proxyRes.statusCode}`,
      );
    });
    proxy.on('error', (err, req) => {
      // Vite logs the address too, after this
      req.url = forLog(req.url ?? '');
      console.error(`[Proxy] ${req.method} ${req.url} ERROR:`, err.message);
    });
  },
});

/**
 * Lets an upload take its time. Node ends every request that has not fully
 * arrived after five minutes, and a piece of film can take longer.
 */
export function slowUploads(): Plugin {
  const allow = ({ httpServer }: { httpServer: object | null }) => {
    if (httpServer) Object.assign(httpServer, { requestTimeout: 0 });
  };
  return {
    name: 'slow-uploads',
    configureServer: allow,
    configurePreviewServer: allow,
  };
}
