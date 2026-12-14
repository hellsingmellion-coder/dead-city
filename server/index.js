// Standalone co-op server for Dead City.
// Run with "bun run start" (or "node server/index.js") after a build.
import { fileURLToPath } from 'node:url';
import { startServer } from './core.js';

const PORT = Number(process.env.COOP_PORT || 3000);
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

// The standalone server is the shared one made for browsers on the network,
// so it listens on every address. COOP_LOCAL=1 keeps it on this computer.
const HOST = process.env.COOP_LOCAL === '1' ? '127.0.0.1' : '0.0.0.0';

const server = await startServer({ port: PORT, distDir: DIST, host: HOST });

if (process.env.COOP_DEDICATED === '1') {
  console.log('Dedicated mode: rooms stay open, host migration is always on.');
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await server.close();
    process.exit(0);
  });
}

console.log('Share a link like http://<your-address>/?room=ABC12&name=YourName');
