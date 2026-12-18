import { Router } from 'express';
import { addSseClient } from '../events.js';

export function createEventsRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);
    const cleanup = addSseClient(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        cleanup();
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      cleanup();
    });
  });

  return router;
}
