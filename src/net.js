// Small websocket wrapper for co-op rooms.
export class Net {
  constructor() {
    this.ws = null;
    this.id = 0;
    this.role = 'solo';
    this.room = '';
    this.connected = false;
    this.peers = [];
    this.handlers = new Map();
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  emit(type, data) {
    const list = this.handlers.get(type);
    if (list) for (const fn of list) fn(data);
  }

  connect({ room, name, url }) {
    // file:// (desktop build) has no host, so fall back to a local co-op server.
    const defaultBase = location.protocol === 'file:'
      ? 'ws://127.0.0.1:3000/ws'
      : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const base = url || defaultBase;
    const sep = base.includes('?') ? '&' : '?';
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(`${base}${sep}room=${encodeURIComponent(room)}&name=${encodeURIComponent(name)}`); }
      catch (e) { reject(e); return; }
      this.ws = ws;
      const timer = setTimeout(() => { try { ws.close(); } catch (e) { /* ignore */ } reject(new Error('connection timed out')); }, 8000);
      ws.onopen = () => { this.connected = true; };
      ws.onerror = () => { /* close handler reports the failure */ };
      ws.onclose = () => {
        clearTimeout(timer);
        const wasConnected = this.connected;
        this.connected = false;
        if (!this.id) reject(new Error('could not join the room'));
        else if (wasConnected) this.emit('close', {});
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.t === 'welcome') {
          clearTimeout(timer);
          this.id = msg.id;
          this.role = msg.role;
          this.room = msg.room;
          this.peers = msg.peers || [];
          resolve({ id: msg.id, role: msg.role, room: msg.room, peers: this.peers });
        }
        this.emit(msg.t, msg);
      };
    });
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  close() {
    if (this.ws) { try { this.ws.close(); } catch (e) { /* ignore */ } }
    this.ws = null;
    this.connected = false;
    this.id = 0;
  }
}
