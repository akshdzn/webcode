import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { wispServerPlugin } from './wisp-server';

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const ALPINE_EROFS_URL =
  'https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/alpine.erofs';

function distroProxyPlugin(): Plugin {
  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url?.split('?')[0] !== '/distros/alpine.erofs') {
      next();
      return;
    }

    try {
      const headers: Record<string, string> = {};
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(ALPINE_EROFS_URL, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        redirect: 'follow',
      });

      res.statusCode = upstream.status;
      for (const name of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'etag',
        'last-modified',
      ]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
    } catch (err) {
      res.statusCode = 502;
      res.end(`Failed to proxy alpine.erofs: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return {
    name: 'unkernel-distro-proxy',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({
  plugins: [svelte(), distroProxyPlugin(), wispServerPlugin('/wisp')],
  optimizeDeps: {
    exclude: ['unkernel'],
  },
  server: {
    headers: isolationHeaders,
  },
  preview: {
    headers: isolationHeaders,
  },
});
