// Two real desktop clients in one room, on the packaged app.
// Usage: node scripts/test-coop.mjs [path-to-exe]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const EXE = process.argv[2] || join('release', 'win-unpacked', 'Dead City.exe');
const ROOM = 'LAN1';
const HOST_PORT = 3000;

if (!existsSync(EXE)) {
  console.error(`missing ${EXE}. Run "npm run build" and "npx electron-builder --win" first.`);
  process.exit(2);
}

let exitCode = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) exitCode = 1;
}

// Each app gets its own profile folder so two copies do not fight over the cache.
const profile = mkdtempSync(join(tmpdir(), 'deadcity-coop-'));
const open = [];

// The two windows cover each other, and Chromium stops drawing a covered
// window. These switches keep both games running while the test looks at them.
const KEEP_RUNNING = [
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling'
];

async function attach(name, debugPort, extraArgs = []) {
  const child = spawn(EXE, [`--remote-debugging-port=${debugPort}`, ...KEEP_RUNNING, ...extraArgs], { stdio: 'ignore' });
  open.push(child);
  let page = null;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      page = list.find(x => x.type === 'page');
      if (page) break;
    } catch (e) { /* app still starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  if (!page) throw new Error(`${name} did not open a page`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id;
    pending.set(n, res);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');
  const evalJson = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r?.result?.value;
  };
  for (let i = 0; i < 60; i++) {
    if (await evalJson('!!window.__game && window.__game.assetsReady')) break;
    await new Promise(r => setTimeout(r, 500));
  }
  return { name, ws, evalJson };
}

try {
  const host = await attach('host', 9341);
  const hostInfo = await host.evalJson('document.getElementById("netRoom").value = "' + ROOM + '"; window.__game.hostCoop()');
  check('host starts a room', hostInfo && hostInfo.ok && hostInfo.role === 'host', JSON.stringify(hostInfo));

  const client = await attach('client', 9342, [`--user-data-dir=${join(profile, 'client')}`]);
  const clientInfo = await client.evalJson('window.__game.joinCoop("' + ROOM + '")');
  check('client joins the room', clientInfo && clientInfo.ok && clientInfo.role === 'client', JSON.stringify(clientInfo));
  await client.evalJson('window.__worlds = 0; __game.coop.net.on("world", () => { window.__worlds++; }); 0');

  // A window that loses focus pauses itself, and only a running host sends the
  // world. Keep both games running while they settle.
  for (let i = 0; i < 12; i++) {
    await host.evalJson('if (window.__game.state === "paused") window.__game.resume(); 0');
    await client.evalJson('if (window.__game.state === "paused") window.__game.resume(); 0');
    await new Promise(r => setTimeout(r, 300));
  }

  const hs = JSON.parse(await host.evalJson('JSON.stringify({state: __game.state, host: __game.coop.isHost, peers: __game.coop.avatars.size, zombies: __game.zombies.list.filter(z => !z.dead).length})'));
  const cs = JSON.parse(await client.evalJson('JSON.stringify({state: __game.state, client: __game.coop.isClient, peers: __game.coop.avatars.size, zombies: __game.zombies.list.filter(z => !z.dead).length, remote: __game.zombies.remote, worlds: window.__worlds, zmap: __game.coop.zmap.size, total: __game.zombies.list.length})'));
  const hp = JSON.parse(await host.evalJson('JSON.stringify({pz: __game.coop.buildWorld().pz.length, net: __game.zombies.byNet.size})'));
  check('host publishes its zombies', hp.pz > 0, JSON.stringify(hp));
  check('host has the friend avatar', hs.peers === 1, JSON.stringify(hs));
  check('client sees the host avatar', cs.peers === 1, JSON.stringify(cs));
  check('client plays the host world', cs.state === 'playing' && cs.zombies > 0, JSON.stringify(cs));

  // The share switch on the real app.
  const health = await (await fetch(`http://127.0.0.1:${HOST_PORT}/health`)).json();
  check('server is local only by default', health.sharing === false && health.lan.length === 0, JSON.stringify(health));
  const ip = (await (await fetch(`http://127.0.0.1:${HOST_PORT}/share`, { method: 'POST' })).json());
  check('share turns LAN on', ip.sharing === true && ip.lan.length > 0, JSON.stringify(ip));
  const lanHealth = await fetch(`http://${ip.lan[0]}:${HOST_PORT}/health`, { signal: AbortSignal.timeout(2000) })
    .then(r => r.json()).catch(() => null);
  check('LAN address answers after share', !!lanHealth && lanHealth.ok === true, lanHealth ? `http://${ip.lan[0]}:${HOST_PORT}` : 'blocked (check Windows Firewall)');
  const off = await (await fetch(`http://127.0.0.1:${HOST_PORT}/unshare`, { method: 'POST' })).json();
  check('unshare turns LAN off', off.sharing === false, JSON.stringify(off));
  // The host room must survive the switch.
  const still = JSON.parse(await host.evalJson('JSON.stringify({state: __game.state, peers: __game.coop.avatars.size})'));
  check('room survives the switch', still.state === 'playing' && still.peers === 1, JSON.stringify(still));

  const ui = await host.evalJson('document.getElementById("btnShare") ? document.getElementById("btnShare").textContent : ""');
  check('menu shows the share button', typeof ui === 'string' && ui.length > 0, ui);
  try { host.ws.close(); client.ws.close(); } catch (e) { /* ignore */ }
} catch (err) {
  console.error('ERROR', err.message);
  exitCode = 1;
} finally {
  for (const c of open) { try { c.kill(); } catch (e) { /* ignore */ } }
  await new Promise(r => setTimeout(r, 500));
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(exitCode);
}
