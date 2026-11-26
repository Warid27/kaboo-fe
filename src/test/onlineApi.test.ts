import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import type { WebSocket as NodeSocket, WebSocketServer as NodeSocketServer } from 'ws';
import type { KabooSocket as ClientSocket } from '@/services/kabooSocket';

// Real loopback HTTP and WebSocket transport; the server is a deterministic
// protocol fixture, not the deployed Worker. Backend wire tests cover the Worker.
const require = createRequire(import.meta.url);
const { WebSocket, WebSocketServer } = require('ws') as typeof import('ws');
let server: Server;
let wss: NodeSocketServer;
let client: ClientSocket | undefined;
let api: typeof import('@/services/gameApi').gameApi;
let Socket: typeof import('@/services/kabooSocket').KabooSocket;
let requests: Array<{ method: string; path: string; body: unknown }> = [];
const room = { code: 'QA1234', host: 'u1', players: ['u1', 'u2'], ready: ['u2'], status: 'lobby', settings: {} };
const snapshot = { phase: 'initial_look', playerOrder: ['u1', 'u2'], initialPeeked: { u1: [] } };
let peers: NodeSocket[] = [];
let socketPaths: string[] = [];
let messages: unknown[] = [];
function reply(res: import('node:http').ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString();
    requests.push({ method: req.method!, path: req.url!, body: raw ? JSON.parse(raw) : undefined });
    const key = req.method + ' ' + req.url;
    switch (key) {
      case 'POST /auth/register': return reply(res, 201, { user: { id: 'u1', email: 'qa@example.invalid' } });
      case 'POST /auth/session': return reply(res, 200, { user: { id: 'u1', email: 'qa@example.invalid' } });
      case 'GET /auth/me': return reply(res, 200, { user: { id: 'u1', email: 'qa@example.invalid' } });
      case 'GET /rooms': return reply(res, 200, { rooms: [room] });
      case 'POST /rooms': return reply(res, 201, { room });
      case 'POST /rooms/join': return reply(res, 200, { room });
      case 'POST /rooms/QA1234/ready': return reply(res, 200, { isReady: true });
      case 'POST /rooms/QA1234/start': return reply(res, 409, { error: 'NOT_READY', message: 'Players not ready' });
      case 'GET /QA1234/state': return reply(res, 200, { state: snapshot });
      case 'POST /rooms/QA1234/leave':
      case 'DELETE /auth/session': return reply(res, 204);
      default: return reply(res, 404, { error: 'NOT_FOUND' });
    }
  });
  wss = new WebSocketServer({ server });
  wss.on('connection', (peer, req) => {
    peers.push(peer);
    socketPaths.push(req.url!);
    peer.on('message', (raw) => {
      const message = JSON.parse(String(raw));
      messages.push(message);
      if (message.t === 'initial-peek') peer.send(JSON.stringify({ t: 'state', state: { ...snapshot, initialPeeked: { u1: [message.cardIndex] } } }));
      if (message.t === 'ping') peer.send(JSON.stringify({ t: 'pong' }));
    });
    peer.send(JSON.stringify({ t: 'state', state: snapshot }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://127.0.0.1:' + (server.address() as AddressInfo).port);
  vi.stubGlobal('WebSocket', WebSocket);
  vi.resetModules();
  api = (await import('@/services/gameApi')).gameApi;
  Socket = (await import('@/services/kabooSocket')).KabooSocket;
});

afterEach(() => {
  client?.disconnect();
  client = undefined;
  for (const peer of peers) peer.terminate();
  peers = [];
  requests = [];
  socketPaths = [];
  messages = [];
});

afterAll(async () => {
  for (const peer of wss.clients) peer.terminate();
  await new Promise<void>((resolve) => wss.close(() => resolve()));
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Frontend Worker protocol transport integration (loopback fixture)', () => {
  it('registers, logs in, reads the session, and handles empty logout response', async () => {
    expect(await api.register('qa@example.invalid', 'test-password')).toEqual({ userId: 'u1' });
    expect(await api.getMe()).toEqual({ userId: 'u1', email: 'qa@example.invalid' });
    await expect(api.logout()).resolves.toBeUndefined();
    expect(requests.map(r => r.method + ' ' + r.path)).toEqual([
      'POST /auth/register', 'POST /auth/session', 'GET /auth/me', 'DELETE /auth/session'
    ]);
    expect(requests[0].body).toEqual({ email: 'qa@example.invalid', password: 'test-password' });
  });

  it('creates, lists, joins and leaves a room; preserves meaningful API errors', async () => {
    expect(await api.createRoom()).toEqual(room);
    expect(await api.listRooms()).toEqual([room]);
    expect(await api.joinRoom(room.code)).toEqual(room);
    await api.readyRoom(room.code);
    await expect(api.startRoom(room.code)).rejects.toThrow('Players not ready (NOT_READY)');
    expect(await api.getRoomState(room.code.toLowerCase())).toEqual(snapshot);
    await expect(api.leaveRoom(room.code)).resolves.toBeUndefined();
    expect(requests.find(r => r.path === '/rooms/join')?.body).toEqual({ code: room.code });
  });

  it('receives state, sends a move, reconnects and stops reconnecting when kicked', async () => {
    client = new Socket();
    const states = vi.fn();
    const connected = vi.fn();
    const kicked = vi.fn();
    client.on('state', states);
    client.on('connected', connected);
    client.on('kicked', kicked);
    expect(client.send({ t: 'ready' })).toBe(false);
    client.connect(room.code);
    await vi.waitFor(() => expect(states).toHaveBeenCalledWith(snapshot));
    expect(socketPaths).toEqual(['/QA1234/ws']);
    expect(client.send({ t: 'initial-peek', cardIndex: 0 })).toBe(true);
    await vi.waitFor(() => expect(states).toHaveBeenLastCalledWith({ ...snapshot, initialPeeked: { u1: [0] } }));
    expect(messages).toContainEqual({ t: 'initial-peek', cardIndex: 0 });
    peers[0].terminate();
    await vi.waitFor(() => expect(connected).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(socketPaths).toEqual(['/QA1234/ws', '/QA1234/ws']);
    peers[1].close(4001, 'Kicked');
    await vi.waitFor(() => expect(kicked).toHaveBeenCalledTimes(1));
    expect(client.state).toBe('disconnected');
    await new Promise(resolve => setTimeout(resolve, 1200));
    expect(connected).toHaveBeenCalledTimes(2);
  }, 10000);
});
