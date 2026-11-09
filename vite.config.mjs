// `npm run dev`: a live local copy of Personal OS at http://localhost:5173.
// Every save in src/, legacy/, config/ or VERSION rebuilds the app and reloads the tab.
// Production builds use `npm run build` (scripts/build.mjs); this file only configures the dev server.
import path from 'node:path';
import { ROOT, WATCH, assemble } from './scripts/assemble.mjs';

const escape = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const BANNER = '<div id="pos-dev-banner" role="note" style="position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:2147483000;'
  + 'padding:4px 12px;border-radius:999px;background:#7a5200;color:#fff;font:12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;'
  + 'opacity:.85;pointer-events:none">Development copy · localhost · its data is separate from your everyday app</div>';

function personalOSDev() {
  const watched = WATCH.map(p => path.join(ROOT, p));
  const isWatched = file => watched.some(p => file === p || file.startsWith(p + path.sep));
  return {
    name: 'personal-os-dev',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(watched);
      for (const event of ['change', 'add', 'unlink']) server.watcher.on(event, file => {
        if (isWatched(file)) { server.config.logger.info('rebuilding after ' + path.relative(ROOT, file), { timestamp: true }); server.ws.send({ type: 'full-reload' }); }
      });
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '/').split('?')[0];
        if (url === '/release.json') {
          // The app compares this with its own build to notice newer releases, as on the hosted site.
          try { const { version, build } = assemble(); res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ app: 'personal-os', version, build }, null, 2) + '\n'); }
          catch { res.statusCode = 500; return res.end('{}'); }
        }
        if (url !== '/' && url !== '/index.html') return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const { html } = assemble();
          res.end(html.replace('</head>', '<script type="module" src="/@vite/client"></script></head>').replace(/<body([^>]*)>/, '<body$1>' + BANNER));
        } catch (error) {
          res.statusCode = 500;
          res.end('<!doctype html><title>Build error</title><script type="module" src="/@vite/client"></script>'
            + '<pre style="white-space:pre-wrap;font:14px monospace;padding:24px">Build error: ' + escape(error.message) + '\n\nFix the file and save; this page reloads.</pre>');
        }
      });
    }
  };
}

export default {
  root: ROOT,
  publicDir: 'static',
  clearScreen: false,
  server: { port: 5173, host: 'localhost' },
  optimizeDeps: { entries: [], noDiscovery: true },
  plugins: [personalOSDev()]
};
