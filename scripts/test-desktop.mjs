// Smoke test for the packaged desktop app.
// Usage: node scripts/test-desktop.mjs [path-to-exe]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const EXE = process.argv[2] || join('release', 'win-unpacked', 'Dead City.exe');
const PORT = 9333;

if (!existsSync(EXE)) {
  console.error(`missing ${EXE}. Run "bun run build" and "npx electron-builder --win" first.`);
  process.exit(2);
}

const child = spawn(EXE, [`--remote-debugging-port=${PORT}`], { stdio: 'ignore' });
let ws;
let id = 0;
const pending = new Map();

function send(method, params = {}) {
  return new Promise((resolve) => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}

async function page() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const p = list.find(x => x.type === 'page');
      if (p) return p;
    } catch (e) { /* app still starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('app did not open a page');
}

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
}

try {
  const p = await page();
  ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  };
  await send('Runtime.enable');

  const evalJson = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };

  // The page can open before the game script runs.
  for (let i = 0; i < 40; i++) {
    if (await evalJson('!!window.__game')) break;
    await new Promise(r => setTimeout(r, 250));
  }
  const boot = JSON.parse(await evalJson('JSON.stringify({ title: document.title, canvas: !!document.querySelector("canvas"), game: !!window.__game })'));
  check('window and canvas load', boot.canvas && boot.game, boot.title);

  // Wait for the models and sounds to finish loading, then start.
  for (let i = 0; i < 40; i++) {
    const ready = await evalJson('!!window.__game && window.__game.assetsReady');
    if (ready) break;
    await new Promise(r => setTimeout(r, 500));
  }
  await evalJson('window.__test.start()');
  await new Promise(r => setTimeout(r, 6000));
  // A window that opens without focus pauses itself, so resume before reading.
  await evalJson('if (window.__game.state === "paused") window.__game.resume(); 0');
  await new Promise(r => setTimeout(r, 500));
  const state = JSON.parse(await evalJson('JSON.stringify(window.__test.state())'));
  check('single player starts', state.state === 'playing', state.state);
  check('zombies spawn', state.zombies > 0, `${state.zombies} zombies`);

  const audio = await evalJson('window.__game.audio.samples ? Object.keys(window.__game.audio.samples).length : 0');
  check('sounds load from file://', audio > 0, `${audio} sounds`);

  await new Promise(r => setTimeout(r, 2200));
  const fps = await evalJson('document.getElementById("fpsCounter") ? document.getElementById("fpsCounter").textContent : ""');
  check('frame counter shows', /\d+ FPS/.test(fps || ''), fps);

  await evalJson('window.__game.save(); JSON.stringify({ saved: !!localStorage.getItem("deadCitySaveV1") })');
  const saved = JSON.parse(await evalJson('JSON.stringify({ saved: !!localStorage.getItem("deadCitySaveV1"), state: window.__test.state().state })'));
  check('save is written', saved.saved);

  const coop = await evalJson('fetch("http://127.0.0.1:3000/health").then(r => r.ok).catch(() => false)');
  check('embedded co-op server answers', coop === true);
} catch (err) {
  console.error('ERROR', err.message);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch (e) {}
  child.kill();
}
