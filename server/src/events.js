/**
 * Lightweight in-process Server-Sent Events hub.
 * Broadcasts live crowd report updates and charger verification/merge events
 * so connected clients can re-plan routes immediately (well within 1 minute).
 */
const clients = new Set();

export function addSseClient(res) {
  clients.add(res);
  return () => {
    clients.delete(res);
  };
}

export function broadcastEvent(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(data);
    } catch {
      clients.delete(res);
    }
  }
}

export function getConnectedClientCount() {
  return clients.size;
}
