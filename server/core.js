// Co-op server core. Works in Bun and in Node (the desktop build uses Node).
// It serves the built game and relays room messages. The first player in a
// room is the host and runs the world. If the host leaves, the next player is
// promoted and the last world snapshot is handed over.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { WebSocketServer } from 'ws';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.ico': 'image/x-icon'
};

// Room hub. Shared by the standalone server and the desktop app.
export function createHub(log = console.log) {
  const rooms = new Map();
  let nextId = 1;

  function roomOf(code) {
    let room = rooms.get(code);
    if (!room) {
      room = { clients: new Map(), hostId: 0, lastWorld: null };
      rooms.set(code, room);
    }
    return room;
  }

  function sendTo(sock, msg) {
    try { sock.send(JSON.stringify(msg)); } catch (e) { /* socket already gone */ }
  }

  function broadcast(room, exceptId, msg) {
    for (const [id, c] of room.clients) if (id !== exceptId) sendTo(c, msg);
  }

  return {
    rooms,
    get size() { return rooms.size; },

    open(ws, { room: code, name }) {
      const room = roomOf(code);
      const id = nextId++;
      const role = room.clients.size === 0 ? 'host' : 'client';
      ws.data = { id, role, room: code, name };
      if (role === 'host') room.hostId = id;
      room.clients.set(id, ws);
      const peers = [];
      for (const [pid, c] of room.clients) {
        if (pid !== id) peers.push({ id: pid, name: c.data.name });
      }
      sendTo(ws, { t: 'welcome', id, role, room: code, peers });
      broadcast(room, id, { t: 'join', id, name });
      log(`[room ${code}] ${name} joined as ${role} (${room.clients.size} online)`);
    },

    message(ws, raw) {
      const room = rooms.get(ws.data.room);
      if (!room) return;
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
      if (!msg || typeof msg !== 'object') return;
      msg.from = ws.data.id;
      msg.name = ws.data.name;
      // Keep the latest world snapshot so a promoted host can take over.
      if (msg.t === 'world') room.lastWorld = msg;
      // Player hits go to the host, who owns the zombies.
      if (msg.t === 'hit') {
        const host = room.clients.get(room.hostId);
        if (host && host !== ws) sendTo(host, msg);
        return;
      }
      broadcast(room, ws.data.id, msg);
    },

    close(ws) {
      const room = rooms.get(ws.data.room);
      if (!room) return;
      const id = ws.data.id;
      room.clients.delete(id);
      if (room.clients.size === 0) { rooms.delete(ws.data.room); return; }
      broadcast(room, id, { t: 'leave', id });
      if (id !== room.hostId) return;
      // Promote the remaining client with the lowest id instead of closing.
      let newHost = null;
      for (const pid of room.clients.keys()) {
        if (newHost === null || pid < newHost) newHost = pid;
      }
      room.hostId = newHost;
      const newHostWs = room.clients.get(newHost);
      const newHostName = newHostWs?.data?.name || 'SURVIVOR';
      // Hand the world to the new host.
      sendTo(newHostWs, { t: 'hostmigrate', lastWorld: room.lastWorld });
      // Tell the others so they can show a message; world flow continues.
      for (const [pid, c] of room.clients) {
        if (pid === newHost) continue;
        sendTo(c, { t: 'hostchanged', id: newHost, name: newHostName });
      }
      log(`[room ${ws.data.room}] host ${id} left; promoted ${newHost} (${newHostName})`);
    }
  };
}

function safePath(distDir, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = normalize(join(distDir, rel));
  if (!full.startsWith(normalize(distDir))) return null;
  return full;
}

async function readStatic(distDir, pathname) {
  const path = safePath(distDir, pathname);
  if (path) {
    try {
      const body = await readFile(path);
      return { body, type: MIME[extname(path).toLowerCase()] || 'application/octet-stream' };
    } catch (e) { /* fall through to index.html */ }
  }
  try {
    const body = await readFile(join(distDir, 'index.html'));
    return { body, type: MIME['.html'] };
  } catch (e) {
    return null;
  }
}

// Addresses a friend on the same network can use.
function lanAddresses() {
  const out = [];
  const nets = networkInterfaces();
  for (const list of Object.values(nets || {})) {
    for (const n of list || []) {
      if (n.family === 'IPv4' && !n.internal) out.push(n.address);
    }
  }
  return out;
}

function isLoopback(addr) {
  return addr === '127.0.0.1' || addr === 'localhost' || addr === '::1';
}

function isLocalRequest(req) {
  const a = req.socket?.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function sendJson(res, body, status = 200) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*'
  });
  res.end(JSON.stringify(body));
}

function listenOn(server, port, addr) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') finish(false);
      else finish(false);
    });
    server.listen(port, addr, () => finish(true));
  });
}

// Start the co-op server. Resolves once the port is open.
// By default it answers on 127.0.0.1 only. A LAN share opens extra
// listeners on the same port so friends on the network can join.
export async function startServer({ port = 3000, distDir, host = '127.0.0.1', log = console.log } = {}) {
  const hub = createHub(log);
  const shareServers = [];
  let sharing = !isLoopback(host);
  let realPort = port;
  let closed = false;

  const state = () => ({
    ok: true,
    rooms: hub.size,
    port: realPort,
    host,
    sharing,
    lan: sharing ? lanAddresses() : []
  });

  const wss = new WebSocketServer({ noServer: true });

  const closeShareServers = () => new Promise((done) => {
    if (shareServers.length === 0) { done(); return; }
    let left = shareServers.length;
    for (const s of shareServers.splice(0)) {
      try { s.close(() => { if (--left === 0) done(); }); }
      catch (e) { if (--left === 0) done(); }
    }
  });

  async function setShare(want) {
    if (closed) return state();
    if (!want) {
      await closeShareServers();
      sharing = false;
      log('LAN sharing off: local players only');
      return state();
    }
    if (sharing && shareServers.length) return state();
    const addrs = lanAddresses();
    for (const addr of addrs) {
      const s = makeServer();
      const ok = await listenOn(s, realPort, addr);
      if (ok) shareServers.push(s);
      else { try { s.close(); } catch (e) { /* nothing to close */ } }
    }
    sharing = shareServers.length > 0;
    log(sharing
      ? `LAN sharing on: ${lanAddresses().join(', ')}:${realPort}`
      : 'LAN sharing failed: no network address found');
    return state();
  }

  const handler = async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/health') { sendJson(res, state()); return; }
    if (url.pathname === '/share' || url.pathname === '/unshare') {
      if (!isLocalRequest(req)) { sendJson(res, { ok: false, error: 'local only' }, 403); return; }
      const out = await setShare(url.pathname === '/share');
      sendJson(res, out);
      return;
    }
    const file = await readStatic(distDir, url.pathname);
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Run "bun run build" before starting the co-op server.\n');
      return;
    }
    res.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-cache' });
    res.end(file.body);
  };

  function handleUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') { socket.destroy(); return; }
    const room = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const name = (url.searchParams.get('name') || 'SURVIVOR').slice(0, 14).trim() || 'SURVIVOR';
    if (room.length < 3) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, { room, name });
    });
  }

  function makeServer() {
    const s = createServer(handler);
    s.on('upgrade', handleUpgrade);
    return s;
  }

  wss.on('connection', (ws, data) => {
    hub.open(ws, data);
    ws.on('message', (raw) => hub.message(ws, raw));
    ws.on('close', () => hub.close(ws));
    ws.on('error', () => { /* close handler cleans up */ });
  });

  const mainServer = makeServer();
  const opened = await listenOn(mainServer, port, host);
  if (!opened) throw new Error(`co-op server could not listen on ${host}:${port}`);
  const addr = mainServer.address();
  realPort = typeof addr === 'object' && addr ? addr.port : port;
  log(`Dead City co-op server listening on http://${host}:${realPort}`);

  return {
    port: realPort,
    hub,
    state,
    setShare,
    close: () => new Promise((done) => {
      closed = true;
      for (const ws of wss.clients) { try { ws.terminate(); } catch (e) { /* closed */ } }
      wss.close();
      const servers = [...shareServers.splice(0), mainServer];
      let left = servers.length;
      for (const s of servers) {
        try { s.close(() => { if (--left === 0) done(); }); }
        catch (e) { if (--left === 0) done(); }
      }
    })
  };
}
