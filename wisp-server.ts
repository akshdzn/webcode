import net from 'node:net';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Plugin } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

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

function encodePacket(type: number, streamId: number, payload?: Uint8Array): Buffer {
  const buf = Buffer.allocUnsafe(5 + (payload?.length ?? 0));
  buf[0] = type;
  buf.writeUInt32LE(streamId, 1);
  if (payload && payload.length > 0) {
    buf.set(payload, 5);
  }
  return buf;
}

function encodeContinue(streamId: number, credit: number): Buffer {
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, credit, true);
  return encodePacket(WISP_TYPE_CONTINUE, streamId, payload);
}

function encodeClose(streamId: number, reason: number): Buffer {
  return encodePacket(WISP_TYPE_CLOSE, streamId, Uint8Array.of(reason));
}

function mapSocketError(err: NodeJS.ErrnoException): number {
  switch (err.code) {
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

interface StreamState {
  socket: net.Socket;
  credit: number;
  closed: boolean;
}

function attachWispServer(httpServer: HttpServer | null | undefined, path = '/wisp') {
  if (!httpServer) return;

  const wss = new WebSocketServer({ noServer: true });
  const normalizedPath = path.replace(/\/+$/, '');

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqPath = (req.url ?? '').split('?')[0].replace(/\/+$/, '');
    if (reqPath !== normalizedPath) return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  };

  httpServer.on('upgrade', onUpgrade);

  wss.on('connection', (ws: WebSocket) => {
    const streams = new Map<number, StreamState>();

    const safeSend = (frame: Buffer) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(frame);
      }
    };

    const closeStream = (streamId: number, reason: number, notifyClient: boolean) => {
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

    ws.on('message', (raw: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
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
        const state: StreamState = {
          socket,
          credit: INITIAL_CREDIT,
          closed: false,
        };
        streams.set(streamId, state);

        socket.on('data', (chunk: Buffer) => {
          if (state.closed) return;
          safeSend(encodePacket(WISP_TYPE_DATA, streamId, chunk));
        });

        socket.on('error', (err: NodeJS.ErrnoException) => {
          closeStream(streamId, mapSocketError(err), true);
        });

        socket.on('close', (hadError: boolean) => {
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

  httpServer.on('close', () => {
    httpServer.off('upgrade', onUpgrade);
    wss.close();
  });
}

export function wispServerPlugin(path = '/wisp'): Plugin {
  return {
    name: 'unkernel-wisp-server',
    configureServer(server) {
      attachWispServer(server.httpServer as HttpServer | null, path);
    },
    configurePreviewServer(server) {
      attachWispServer(server.httpServer as HttpServer | null, path);
    },
  };
}
