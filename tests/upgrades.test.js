import { describe, expect, test } from 'bun:test';
import { UPGRADES, computeStats, BOT_MAX, BASE_STATS } from '../src/config.js';
import { packSave, parseSave, SAVE_VERSION, saveLabel } from '../src/save.js';
import { readPad, DEADZONE } from '../src/gamepad.js';

const numeric = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => typeof v === 'number'));
const bools = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => typeof v === 'boolean'));

function diff(a, b) {
  const keys = [];
  for (const [k, v] of Object.entries(numeric(b))) {
    if (numeric(a)[k] !== v) keys.push(k);
  }
  for (const [k, v] of Object.entries(bools(b))) {
    if (bools(a)[k] !== v) keys.push(k);
  }
  return keys;
}

describe('upgrade balance', () => {
  test('there are 32 upgrades', () => {
    expect(UPGRADES.length).toBe(32);
  });

  test('every upgrade id is unique', () => {
    const ids = UPGRADES.map(u => u.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('every upgrade changes at least one stat at rank 1', () => {
    const base = computeStats({});
    const flat = [];
    for (const u of UPGRADES) {
      const lv = { [u.id]: 1 };
      const keys = diff(base, computeStats(lv));
      if (keys.length === 0) flat.push(u.id);
    }
    expect(flat).toEqual([]);
  });

  test('every upgrade gets stronger at its max rank', () => {
    const weak = [];
    for (const u of UPGRADES) {
      const one = computeStats({ [u.id]: 1 });
      const max = computeStats({ [u.id]: u.max });
      if (diff(one, max).length === 0) weak.push(u.id);
    }
    expect(weak).toEqual([]);
  });

  test('squad slots never pass the bot limit', () => {
    const s = computeStats({ squad_slot: BOT_MAX + 4 });
    expect(s.botCount).toBe(BOT_MAX);
  });

  test('armor and spread stay inside their bounds', () => {
    const s = computeStats({ surv_armor: 99, combat_acc: 99 });
    expect(s.armor).toBeLessThanOrEqual(0.6);
    expect(s.spreadMul).toBeGreaterThanOrEqual(0.25);
  });

  test('base stats are not mutated', () => {
    const before = JSON.stringify(BASE_STATS);
    computeStats({ combat_damage: 3 });
    expect(JSON.stringify(BASE_STATS)).toBe(before);
  });
});

describe('save data', () => {
  const game = {
    kills: 42, points: 7, pointCounter: 1,
    levels: { combat_damage: 2 },
    missions: { index: 3, progress: 4 },
    weapons: { current: 2, states: [{ mag: 5, reserve: Infinity }, { mag: 0, reserve: 30 }] },
    player: { health: 133.5, pos: { x: 1.5, y: 0.2, z: -8 }, camYaw: 1.1 }
  };

  test('packSave keeps the important fields', () => {
    const s = packSave(game);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.kills).toBe(42);
    expect(s.levels.combat_damage).toBe(2);
    expect(s.ammoStates[0].reserve).toBe(-1);
    expect(s.ammoStates[1].reserve).toBe(30);
    expect(s.savedAt).toBeGreaterThan(0);
  });

  test('a packed save parses back', () => {
    const back = parseSave(JSON.stringify(packSave(game)));
    expect(back.kills).toBe(42);
    expect(back.weapon).toBe(2);
    expect(back.missionIndex).toBe(3);
    expect(back.z).toBe(-8);
  });

  test('broken data returns null', () => {
    expect(parseSave('')).toBe(null);
    expect(parseSave('not json')).toBe(null);
    expect(parseSave('{"points":4}')).toBe(null);
  });

  test('old version 1 saves are filled in', () => {
    const old = JSON.stringify({ kills: 5, points: 2 });
    const s = parseSave(old);
    expect(s).not.toBe(null);
    expect(s.version).toBe(1);
    expect(s.levels).toEqual({});
    expect(s.x).toBe(null);
  });

  test('the menu label shows progress', () => {
    expect(saveLabel(null)).toBe('NEW SURVIVOR');
    expect(saveLabel({ kills: 0 })).toBe('NEW SURVIVOR');
    expect(saveLabel({ kills: 9, points: 3 })).toBe('9 KILLS · 3 PT');
  });
});

describe('gamepad mapping', () => {
  test('no pad gives neutral values', () => {
    const s = readPad(null);
    expect(s.connected).toBe(false);
    expect(s.moveX).toBe(0);
    expect(s.fire).toBe(false);
  });

  test('small stick values sit inside the deadzone', () => {
    const pad = { axes: [DEADZONE / 2, 0, 0, 0], buttons: [] };
    expect(readPad(pad).moveX).toBe(0);
  });

  test('full stick values map to movement', () => {
    const pad = { axes: [0, -1, 1, 0], buttons: [] };
    const s = readPad(pad);
    expect(s.moveY).toBe(-1);
    expect(s.lookX).toBe(1);
  });

  test('buttons map to actions', () => {
    const pressed = Array.from({ length: 16 }, () => ({ pressed: false }));
    pressed[7] = { pressed: true };
    pressed[0] = { pressed: true };
    const s = readPad({ axes: [0, 0, 0, 0], buttons: pressed });
    expect(s.fire).toBe(true);
    expect(s.jump).toBe(true);
    expect(s.reload).toBe(false);
  });
});
