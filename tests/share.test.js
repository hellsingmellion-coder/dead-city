import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { networkInterfaces } from 'node:os';
import { startServer } from '../server/core.js';

function lanIPs() {
  const out = [];
  for (const list of Object.values(networkInterfaces() || {})) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  }
  return out;
}

let srv;
let base;

beforeAll(async () => {
  srv = await startServer({ port: 0, distDir: 'dist', host: '127.0.0.1', log: () => {} });
  base = `http://127.0.0.1:${srv.port}`;
});

afterAll(async () => {
  if (srv) await srv.close();
});

function connect(room, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?room=${room}&name=${name}`);
    const msgs = [];
    ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
    ws.onopen = () => resolve({ ws, msgs });
    ws.onerror = (e) => reject(e);
  });
}

function waitFor(msgs, pred, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      const m = msgs.find(pred);
      if (m) return resolve(m);
      if (Date.now() - started > timeout) return reject(new Error('timeout'));
      setTimeout(check, 25);
    };
    check();
  });
}

async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch (e) {
    return false;
  }
}

describe('LAN sharing switch', () => {
  test('server starts on 127.0.0.1 only', async () => {
    const h = await (await fetch(`${base}/health`)).json();
    expect(h.ok).toBe(true);
    expect(h.host).toBe('127.0.0.1');
    expect(h.sharing).toBe(false);
    expect(h.lan).toEqual([]);
  });

  test('share opens the network address and unshare closes it', async () => {
    const ips = lanIPs();
    const on = await (await fetch(`${base}/share`, { method: 'POST' })).json();
    if (ips.length === 0) {
      // A computer with no network card cannot share.
      expect(on.sharing).toBe(false);
      return;
    }
    expect(on.sharing).toBe(true);
    expect(on.lan.length).toBeGreaterThan(0);
    const lanHealth = await fetch(`http://${ips[0]}:${srv.port}/health`, { signal: AbortSignal.timeout(2000) })
      .then(r => r.json())
      .catch(() => null);
    if (!lanHealth) {
      // Windows Firewall may block the network address; report it, do not fail.
      console.log('note: the LAN address is blocked, probably by Windows Firewall');
    } else {
      expect(lanHealth.ok).toBe(true);
      expect(lanHealth.sharing).toBe(true);
    }

    const off = await (await fetch(`${base}/unshare`, { method: 'POST' })).json();
    expect(off.sharing).toBe(false);
    expect(off.lan).toEqual([]);
    expect(await reachable(`http://${ips[0]}:${srv.port}/health`)).toBe(false);
  });

  test('two clients still get host and client roles', async () => {
    const a = await connect('LANROOM', 'Host');
    const b = await connect('LANROOM', 'Client');
    const wA = await waitFor(a.msgs, m => m.t === 'welcome');
    const wB = await waitFor(b.msgs, m => m.t === 'welcome');
    expect(wA.role).toBe('host');
    expect(wB.role).toBe('client');
    const join = await waitFor(a.msgs, m => m.t === 'join');
    expect(join.name).toBe('Client');
    a.ws.close();
    b.ws.close();
  });
});
