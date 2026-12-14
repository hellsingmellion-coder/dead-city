// Gamepad support. The mapping is a pure function so it can be tested in Node.
export const DEADZONE = 0.18;
export const LOOK_SPEED = 620;

function axis(v, dz = DEADZONE) {
  if (!Number.isFinite(v)) return 0;
  const a = Math.abs(v);
  if (a < dz) return 0;
  // Rescale so the stick leaves the deadzone smoothly.
  return Math.sign(v) * ((a - dz) / (1 - dz));
}

// Standard gamepad layout. Returns neutral values for no pad.
export function readPad(pad) {
  const neutral = {
    connected: false, moveX: 0, moveY: 0, lookX: 0, lookY: 0,
    fire: false, aim: false, reload: false, jump: false,
    sprint: false, pause: false, dodge: false, interact: false, melee: false
  };
  if (!pad || !pad.axes || !pad.buttons) return neutral;
  const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
  return {
    connected: true,
    moveX: axis(pad.axes[0]),
    moveY: axis(pad.axes[1]),
    lookX: axis(pad.axes[2]),
    lookY: axis(pad.axes[3]),
    fire: b(7),
    aim: b(6),
    melee: b(5) || b(4),
    reload: b(2),
    jump: b(0),
    dodge: b(1),
    interact: b(3),
    sprint: b(10),
    pause: b(9)
  };
}

export class GamepadInput {
  constructor() {
    this.prev = {};
    this.padIndex = null;
  }

  pick() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (pad && pad.connected) return pad;
    }
    return null;
  }

  // Pressed this frame only, so a held button does not repeat an action.
  tap(state, key) {
    const now = !!state[key];
    const was = !!this.prev[key];
    return now && !was;
  }

  poll(game, dt) {
    const pad = this.pick();
    const state = readPad(pad);
    const prev = this.prev;
    this.prev = state;
    if (!state.connected) {
      if (prev.connected) this.release(game);
      return false;
    }
    const input = game.input;
    input.forward = state.moveY < -0.25;
    input.back = state.moveY > 0.25;
    input.left = state.moveX < -0.25;
    input.right = state.moveX > 0.25;
    input.sprint = state.sprint;
    input.aim = state.aim && game.state === 'playing';

    if (game.state === 'playing') {
      if (state.lookX || state.lookY) {
        const inv = game.settings.invertY ? -1 : 1;
        game.player.onMouseMove(state.lookX * LOOK_SPEED * dt, state.lookY * LOOK_SPEED * dt * inv);
      }
      if (state.fire && !prev.fire) { game.audio.ensure(); game.weapons.pullTrigger(); }
      if (!state.fire && prev.fire) game.weapons.releaseTrigger();
      if (!state.aim && prev.aim) input.aim = false;
      if (this.tap(state, 'reload')) game.weapons.startReload();
      if (this.tap(state, 'jump')) game.player.jump();
      if (this.tap(state, 'dodge')) game.player.dodge();
      if (this.tap(state, 'interact')) game.player.interact();
      if (this.tap(state, 'melee')) game.player.melee();
      if (this.tap(state, 'pause')) game.pause();
    } else if (this.tap(state, 'pause')) {
      if (game.state === 'paused') game.resume();
      else if (game.state === 'dead') game.respawn();
    }
    return true;
  }

  release(game) {
    const input = game.input;
    input.forward = input.back = input.left = input.right = false;
    input.sprint = false;
    input.aim = false;
    game.weapons?.releaseTrigger();
  }
}
