const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

let win = null;
let coopServer = null;

// The desktop build runs its own co-op server, so HOST ROOM works without a
// separate terminal. It answers on 127.0.0.1 only; the player turns on LAN
// sharing from the menu when a friend must join. If the port is busy, single
// player still works.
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

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    fullscreen: true,
    autoHideMenuBar: true,
    webPreferences: {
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
  if (coopServer) { try { await coopServer.close(); } catch (e) {} coopServer = null; }
});
