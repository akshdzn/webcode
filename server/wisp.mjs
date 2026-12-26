import http from 'node:http';
import net from 'node:net';
import { Readable } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const WISP_PATH = (process.env.WISP_PATH || '/wisp').replace(/\/+$/, '');
const ALPINE_EROFS_URL =
  process.env.ALPINE_EROFS_URL ||
  'https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/alpine.erofs';

// Optional comma-separated allowlist of Origin headers for Wisp WebSocket connections.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const WISP_TYPE_CONNECT = 1;
const WISP_TYPE_DATA = 2;
const WISP_TYPE_CONTINUE = 3;
const WISP_TYPE_CLOSE = 4;

const STREAM_TYPE_TCP = 1;

const CLOSE_UNSPECIFIED = 0x01;
const CLOSE_VOLUNTARY = 0x02;
const CLOSE_NETWORK_ERROR = 0x03;
const CLOSE_INVALID_INFO = 0x41;
const CLOSE_HOST_UNREACHABLE = 0x42;
const CLOSE_CONNECT_TIMEOUT = 0x43;
const CLOSE_CONNECTION_REFUSED = 0x44;
const CLOSE_BLOCKED = 0x48;

const INITIAL_CREDIT = 128;
const CREDIT_REFILL_THRESHOLD = 64;

const decoder = new TextDecoder();

function encodePacket(type, streamId, payload) {
  const buf = Buffer.allocUnsafe(5 + (payload?.length ?? 0));
  buf[0] = type;
  buf.writeUInt32LE(streamId, 1);
  if (payload && payload.length > 0) {
    buf.set(payload, 5);
  }
  return buf;
}

function encodeContinue(streamId, credit) {
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, credit, true);
  return encodePacket(WISP_TYPE_CONTINUE, streamId, payload);
}

function encodeClose(streamId, reason) {
  return encodePacket(WISP_TYPE_CLOSE, streamId, Uint8Array.of(reason));
}

function mapSocketError(err) {
  switch (err?.code) {
    case 'ECONNREFUSED':
      return CLOSE_CONNECTION_REFUSED;
    case 'ETIMEDOUT':
      return CLOSE_CONNECT_TIMEOUT;
    case 'ENOTFOUND':
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return CLOSE_HOST_UNREACHABLE;
    default:
      return CLOSE_NETWORK_ERROR;
  }
}

function isOriginAllowed(origin) {
  if (ALLOWED_ORIGINS.length === 0) return true;
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

async function handleDistroProxy(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }

  try {
    const headers = {};
    if (typeof req.headers.range === 'string') {
      headers.Range = req.headers.range;
    }

    const upstream = await fetch(ALPINE_EROFS_URL, {
      method: req.method,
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

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges, ETag'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    Readable.fromWeb(upstream.body).pipe(res);
  } catch (err) {
    res.statusCode = 502;
    res.end(`Failed to proxy alpine.erofs: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath === '/distros/alpine.erofs') {
    void handleDistroProxy(req, res);
    return;
  }

  if (reqPath === '/' || reqPath === '/healthz') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('ok\n');
    return;
  }

  res.statusCode = 404;
  res.end('Not Found\n');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const reqPath = (req.url || '').split('?')[0].replace(/\/+$/, '');
  if (reqPath !== WISP_PATH) {
    socket.destroy();
    return;
  }

  if (!isOriginAllowed(req.headers.origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

wss.on('connection', (ws) => {
  const streams = new Map();

  const safeSend = (frame) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(frame);
    }
  };

  const closeStream = (streamId, reason, notifyClient) => {
    const state = streams.get(streamId);
    if (!state || state.closed) return;
    state.closed = true;
    streams.delete(streamId);
    state.socket.destroy();
    if (notifyClient) {
      safeSend(encodeClose(streamId, reason));
    }
  };

  // Wisp handshake: advertise initial per-stream packet buffer credit on stream 0.
  safeSend(encodeContinue(0, INITIAL_CREDIT));

  ws.on('message', (raw, isBinary) => {
    if (!isBinary) return;
    const data = Buffer.isBuffer(raw)
      ? raw
      : Array.isArray(raw)
        ? Buffer.concat(raw)
        : Buffer.from(raw);

    if (data.length < 5) return;

    const type = data[0];
    const streamId = data.readUInt32LE(1);
    const payload = data.subarray(5);

    if (type === WISP_TYPE_CONNECT) {
      if (payload.length < 4 || streams.has(streamId)) {
        safeSend(encodeClose(streamId, CLOSE_INVALID_INFO));
        return;
      }

      const streamType = payload[0];
      const port = payload.readUInt16LE(1);
      const host = decoder.decode(payload.subarray(3)).trim();

      if (!host || port === 0) {
        safeSend(encodeClose(streamId, CLOSE_INVALID_INFO));
        return;
      }

      if (streamType !== STREAM_TYPE_TCP) {
        safeSend(encodeClose(streamId, CLOSE_BLOCKED));
        return;
      }

      const socket = net.createConnection({ host, port });
      const state = {
        socket,
        credit: INITIAL_CREDIT,
        closed: false,
      };
      streams.set(streamId, state);

      socket.on('data', (chunk) => {
        if (state.closed) return;
        safeSend(encodePacket(WISP_TYPE_DATA, streamId, chunk));
      });

      socket.on('error', (err) => {
        closeStream(streamId, mapSocketError(err), true);
      });

      socket.on('close', (hadError) => {
        if (!state.closed) {
          closeStream(streamId, hadError ? CLOSE_NETWORK_ERROR : CLOSE_VOLUNTARY, true);
        }
      });

      return;
    }

    if (type === WISP_TYPE_DATA) {
      const state = streams.get(streamId);
      if (!state || state.closed) return;

      state.credit = Math.max(0, state.credit - 1);
      state.socket.write(payload, (err) => {
        if (err || state.closed) return;
        state.credit = Math.min(INITIAL_CREDIT, state.credit + 1);
        if (state.credit <= CREDIT_REFILL_THRESHOLD || state.credit === INITIAL_CREDIT) {
          safeSend(encodeContinue(streamId, state.credit));
        }
      });
      return;
    }

    if (type === WISP_TYPE_CLOSE) {
      const reason = payload.length > 0 ? payload[0] : CLOSE_UNSPECIFIED;
      closeStream(streamId, reason, false);
    }
  });

  const cleanup = () => {
    for (const [id, state] of streams) {
      if (!state.closed) {
        state.closed = true;
        state.socket.destroy();
      }
      streams.delete(id);
    }
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);
});

server.listen(PORT, HOST, () => {
  console.log(`wisp server listening on http://${HOST}:${PORT} (ws path: ${WISP_PATH}/)`);
});
