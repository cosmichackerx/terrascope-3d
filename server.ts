import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { handleWebSocketUpgrade } from './src/server/rfc6455';
import { MultiplayerHub, normalizeRoomCode } from './src/server/multiplayerHub';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const hub = new MultiplayerHub();

  app.get('/api/multiplayer/health', (_req, res) => {
    res.json({
      ok: true,
      ...hub.getStats(),
    });
  });

  app.post('/api/multiplayer/sessions', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const session = hub.createSession({
      sessionName: typeof body.sessionName === 'string' ? body.sessionName : undefined,
      hostCallsign: typeof body.hostCallsign === 'string' ? body.hostCallsign : undefined,
      regionId: typeof body.regionId === 'string' ? body.regionId : undefined,
      isPrivate: body.isPrivate !== false,
    });
    res.status(201).json({ session });
  });

  app.get('/api/multiplayer/sessions/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code || '');
    const session = hub.getSessionInfo(code);
    if (!session) {
      res.status(404).json({ error: `Session ${code} not found` });
      return;
    }
    res.json({ session });
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  server.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath !== '/ws/multiplayer') {
      socket.destroy();
      return;
    }

    const upgraded = handleWebSocketUpgrade(req, socket, head, {
      onConnect: (wsConn) => {
        wsConn.sendJson({
          type: 'server:ready',
          stats: hub.getStats(),
        });
      },
      onMessage: (wsConn, text) => {
        hub.handleMessage(wsConn, text);
      },
      onClose: (wsConn) => {
        hub.leaveConnection(wsConn.id);
      },
    });

    if (!upgraded) {
      socket.destroy();
    }
  });

  const pruneTimer = setInterval(() => {
    hub.pruneExpiredRooms();
  }, 30_000);
  pruneTimer.unref();

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TerraScope 3D server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TerraScope 3D server:', err);
  process.exit(1);
});
