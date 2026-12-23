import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export interface WsConnection {
  id: string;
  sendJson: (payload: unknown) => void;
  close: (code?: number, reason?: string) => void;
  ping: () => void;
}

interface ParsedFrame {
  opcode: number;
  fin: boolean;
  payload: Buffer;
  bytesConsumed: number;
}

function parseFrame(buffer: Buffer): ParsedFrame | null {
  if (buffer.length < 2) return null;
  const first = buffer[0];
  const second = buffer[1];
  const fin = (first & 0x80) !== 0;
  const opcode = first & 0x0f;
  const masked = (second & 0x80) !== 0;
  let length = second & 0x7f;
  let offset = 2;

  if (length === 126) {
    if (buffer.length < offset + 2) return null;
    length = buffer.readUInt16BE(offset);
    offset += 2;
  } else if (length === 127) {
    if (buffer.length < offset + 8) return null;
    const hi = buffer.readUInt32BE(offset);
    const lo = buffer.readUInt32BE(offset + 4);
    if (hi > 0 || lo > 2 * 1024 * 1024) {
      throw new Error('WebSocket payload too large');
    }
    length = lo;
    offset += 8;
  }

  let maskKey: Buffer | null = null;
  if (masked) {
    if (buffer.length < offset + 4) return null;
    maskKey = buffer.subarray(offset, offset + 4);
    offset += 4;
  }

  if (buffer.length < offset + length) return null;

  const payload = Buffer.from(buffer.subarray(offset, offset + length));
  if (maskKey) {
    for (let i = 0; i < payload.length; i++) {
      payload[i] ^= maskKey[i % 4];
    }
  }

  return {
    opcode,
    fin,
    payload,
    bytesConsumed: offset + length,
  };
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payload]);
}

export interface WsServerHandlers {
  onConnect: (conn: WsConnection) => void;
  onMessage: (conn: WsConnection, text: string) => void;
  onClose: (conn: WsConnection) => void;
}

/**
 * Upgrades an HTTP request to a native RFC 6455 WebSocket connection with zero external packages.
 */
export function handleWebSocketUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  handlers: WsServerHandlers,
): boolean {
  const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
  const keyHeader = req.headers['sec-websocket-key'];
  if (upgradeHeader !== 'websocket' || typeof keyHeader !== 'string' || !keyHeader) {
    return false;
  }

  const accept = crypto
    .createHash('sha1')
    .update(keyHeader + WS_GUID)
    .digest('base64');

  const responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept}`,
    '\r\n',
  ].join('\r\n');

  socket.write(responseHeaders);

  const connId = crypto.randomUUID();
  let closed = false;
  let rxBuffer = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
  let fragmentedChunks: Buffer[] = [];

  const sendFrame = (opcode: number, data: Buffer) => {
    if (closed || socket.destroyed || !socket.writable) return;
    try {
      socket.write(encodeFrame(opcode, data));
    } catch {
      // Ignore write failures on closing socket
    }
  };

  const conn: WsConnection = {
    id: connId,
    sendJson(payload: unknown) {
      sendFrame(0x1, Buffer.from(JSON.stringify(payload), 'utf8'));
    },
    close(code = 1000, reason = '') {
      if (closed) return;
      closed = true;
      const reasonBuf = Buffer.from(reason, 'utf8');
      const body = Buffer.alloc(2 + reasonBuf.length);
      body.writeUInt16BE(code, 0);
      reasonBuf.copy(body, 2);
      sendFrame(0x8, body);
      socket.end();
      handlers.onClose(conn);
    },
    ping() {
      sendFrame(0x9, Buffer.alloc(0));
    },
  };

  handlers.onConnect(conn);

  const processBuffer = () => {
    while (!closed) {
      let frame: ParsedFrame | null;
      try {
        frame = parseFrame(rxBuffer);
      } catch {
        conn.close(1009, 'Frame too large');
        return;
      }
      if (!frame) break;
      rxBuffer = rxBuffer.subarray(frame.bytesConsumed);

      if (frame.opcode === 0x8) {
        if (!closed) {
          closed = true;
          sendFrame(0x8, Buffer.alloc(0));
          socket.end();
          handlers.onClose(conn);
        }
        return;
      }
      if (frame.opcode === 0x9) {
        // Respond to ping with pong
        sendFrame(0xA, frame.payload);
        continue;
      }
      if (frame.opcode === 0xA) {
        // Pong
        continue;
      }
      if (frame.opcode === 0x1 || frame.opcode === 0x0) {
        if (frame.opcode === 0x1 && frame.fin && fragmentedChunks.length === 0) {
          handlers.onMessage(conn, frame.payload.toString('utf8'));
        } else {
          fragmentedChunks.push(frame.payload);
          if (frame.fin) {
            const full = Buffer.concat(fragmentedChunks).toString('utf8');
            fragmentedChunks = [];
            handlers.onMessage(conn, full);
          }
        }
      }
    }
  };

  if (rxBuffer.length > 0) {
    processBuffer();
  }

  socket.on('data', (chunk: Buffer) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);
    processBuffer();
  });

  const handleTerminate = () => {
    if (closed) return;
    closed = true;
    handlers.onClose(conn);
  };

  socket.on('close', handleTerminate);
  socket.on('error', handleTerminate);

  return true;
}
