const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

let win = null;
let coopServer = null;

// The desktop build runs its own co-op server, so HOST ROOM works without a
// separate terminal. It answers on 127.0.0.1 only; the player turns on LAN
// sharing or an internet link from the menu when a friend must join. If the
// port is busy, single player still works.
async function startCoop() {
  try {
    const entry = pathToFileURL(path.join(__dirname, '..', 'server', 'core.js')).href;
    const mod = await import(entry);
    coopServer = await mod.startServer({
      port: Number(process.env.COOP_PORT || 3000),
      distDir: path.join(__dirname, '..', 'dist'),
      host: '127.0.0.1',
      log: (line) => console.log('[coop]', line)
    });
  } catch (err) {
    console.error('[coop] server not started:', err && err.message);
  }
}

// ---- Internet link -------------------------------------------------------
// A free Cloudflare quick tunnel gives the co-op server a public https
// address, so a friend on another network opens one link in a browser.
// The helper is downloaded once, on first use, into the user data folder.
const HELPER_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
let helperPath = '';
let tunnel = null;      // { child }
let tunnelUrl = '';

function helperFile() {
  if (!helperPath) helperPath = path.join(app.getPath('userData'), 'cloudflared.exe');
  return helperPath;
}

function download(url, dest, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 6) { reject(new Error('too many redirects')); return; }
    const req = https.get(url, { headers: { 'user-agent': 'dead-city' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        download(new URL(res.headers.location, url).href, dest, depth + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('download failed: HTTP ' + res.statusCode));
        return;
      }
      const part = dest + '.part';
      const out = fs.createWriteStream(part);
      res.pipe(out);
      out.on('error', reject);
      out.on('finish', () => out.close(() => {
        try { fs.rmSync(dest, { force: true }); fs.renameSync(part, dest); } catch (e) { /* retry next time */ }
        resolve(dest);
      }));
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('download timed out')));
  });
}

async function ensureHelper() {
  const file = helperFile();
  try {
    const st = fs.statSync(file);
    if (st.size > 1000000) return file;
  } catch (e) { /* not downloaded yet */ }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await download(HELPER_URL, file);
  return file;
}

function tunnelPort() {
  return coopServer ? coopServer.port : Number(process.env.COOP_PORT || 3000);
}

function stopTunnel() {
  if (tunnel) {
    try { tunnel.child.kill(); } catch (e) { /* already gone */ }
    tunnel = null;
  }
  tunnelUrl = '';
  return { ok: true, on: false, url: '' };
}

async function startTunnel() {
  if (tunnel && tunnelUrl) return { ok: true, on: true, url: tunnelUrl };
  let file;
  try {
    file = await ensureHelper();
  } catch (e) {
    return { ok: false, on: false, url: '', error: 'helper download failed' };
  }
  const port = tunnelPort();
  const first = await launchTunnel(file, port);
  if (first.ok) return first;
  // The first start can fail on a fresh download (the file is still locked).
  await new Promise((r) => setTimeout(r, 1500));
  if (tunnelUrl) return { ok: true, on: true, url: tunnelUrl };
  return launchTunnel(file, port);
}

function launchTunnel(file, port) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(file, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], { windowsHide: true });
    } catch (e) {
      resolve({ ok: false, on: false, url: '', error: 'helper did not start' });
      return;
    }
    tunnel = { child };
    let settled = false;
    let timer = null;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const scan = (buf) => {
      const m = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !tunnelUrl) {
        tunnelUrl = m[0];
        finish({ ok: true, on: true, url: tunnelUrl });
      }
    };
    child.stdout.on('data', scan);
    child.stderr.on('data', scan);
    child.on('error', () => finish({ ok: false, on: false, url: '', error: 'helper did not start' }));
    child.on('exit', () => {
      tunnel = null;
      tunnelUrl = '';
      finish({ ok: false, on: false, url: '', error: 'the link closed' });
    });
    timer = setTimeout(() => finish({ ok: false, on: false, url: '', error: 'no link after 40 seconds' }), 40000);
  });
}

ipcMain.handle('internet:start', () => startTunnel());
ipcMain.handle('internet:stop', () => stopTunnel());
ipcMain.handle('internet:state', () => ({ ok: true, on: !!tunnelUrl, url: tunnelUrl }));

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    fullscreen: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => { win = null; });
}

app.whenReady().then(async () => {
  await startCoop();
  createWindow();
});

app.on('window-all-closed', () => app.quit());

app.on('before-quit', async () => {
  stopTunnel();
  if (coopServer) { try { await coopServer.close(); } catch (e) {} coopServer = null; }
});
