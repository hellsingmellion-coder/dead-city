import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { spawn } from 'node:child_process';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
let proc;

beforeAll(async () => {
  proc = spawn('bun', ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, COOP_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Wait for server to be ready.
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok || r.status === 404) break;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 100));
  }
});

afterAll(() => {
  try { proc.kill(); } catch (e) {}
});

function connect(room, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?room=${room}&name=${name}`);
    const msgs = [];
    ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
    ws.onopen = () => resolve({ ws, msgs });
    ws.onerror = (e) => reject(e);
  });
}

function waitFor(msgs, pred, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const m = msgs.find(pred);
      if (m) return resolve(m);
      if (Date.now() - start > timeout) return reject(new Error('timeout'));
      setTimeout(check, 25);
    };
    check();
  });
}

describe('co-op smoke', () => {
  test('two clients get host/client roles', async () => {
    const a = await connect('SMOKE1', 'Host');
    const b = await connect('SMOKE1', 'Client');
    const wA = await waitFor(a.msgs, m => m.t === 'welcome');
    const wB = await waitFor(b.msgs, m => m.t === 'welcome');
    expect(wA.role).toBe('host');
    expect(wB.role).toBe('client');
    // Host learns about the client joining.
    const join = await waitFor(a.msgs, m => m.t === 'join');
    expect(join.name).toBe('Client');
    a.ws.close();
    b.ws.close();
  });

  test('world relay and hit routing', async () => {
    const a = await connect('SMOKE2', 'Host');
    const b = await connect('SMOKE2', 'Client');
    await waitFor(a.msgs, m => m.t === 'welcome');
    await waitFor(b.msgs, m => m.t === 'welcome');

    // Client sends a world snapshot -> host receives it.
    b.ws.send(JSON.stringify({ t: 'world', zombies: 5 }));
    const worldOnHost = await waitFor(a.msgs, m => m.t === 'world' && m.from !== a.msgs.find(x=>x.t==='welcome').id);
    expect(worldOnHost.zombies).toBe(5);

    // Client sends a hit -> only host receives (not echoed to client).
    const beforeClient = b.msgs.length;
    b.ws.send(JSON.stringify({ t: 'hit', netId: 1, dmg: 10 }));
    const hitOnHost = await waitFor(a.msgs, m => m.t === 'hit');
    expect(hitOnHost.dmg).toBe(10);
    await new Promise(r => setTimeout(r, 200));
    const clientGotHit = b.msgs.slice(beforeClient).some(m => m.t === 'hit');
    expect(clientGotHit).toBe(false);

    a.ws.close();
    b.ws.close();
  });

  test('host migration on host leave', async () => {
    const a = await connect('SMOKE3', 'Host');
    const b = await connect('SMOKE3', 'Client');
    await waitFor(a.msgs, m => m.t === 'welcome');
    await waitFor(b.msgs, m => m.t === 'welcome');

    // Host publishes a world snapshot to hand over.
    a.ws.send(JSON.stringify({ t: 'world', zombies: 42 }));
    await waitFor(b.msgs, m => m.t === 'world');

    a.ws.close();
    const migrated = await waitFor(b.msgs, m => m.t === 'hostmigrate');
    expect(migrated.lastWorld).not.toBeNull();
    expect(migrated.lastWorld.zombies).toBe(42);
    b.ws.close();
  });
});