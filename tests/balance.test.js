import { describe, expect, test } from 'bun:test';
import { botWeaponForIndex, BOT_WEAPONS, zombieCap, spawnInterval, spawnBatch, spawnDensity } from '../src/balance.js';

describe('bot weapons', () => {
  test('cycles through the weapon list', () => {
    expect(botWeaponForIndex(0)).toBe('rifle');
    expect(botWeaponForIndex(1)).toBe('smg');
    expect(botWeaponForIndex(2)).toBe('shotgun');
    expect(botWeaponForIndex(BOT_WEAPONS.length)).toBe(BOT_WEAPONS[0]);
  });

  test('returns a known weapon for any index', () => {
    for (let i = 0; i < 50; i++) {
      expect(BOT_WEAPONS).toContain(botWeaponForIndex(i));
    }
  });

  test('never returns the rocket launcher', () => {
    for (let i = 0; i < 50; i++) {
      expect(botWeaponForIndex(i)).not.toBe('rocket');
    }
  });
});

describe('zombie growth', () => {
  test('starts at 100', () => {
    expect(zombieCap(0)).toBe(100);
  });

  test('grows by four per second', () => {
    expect(zombieCap(1)).toBe(104);
    expect(zombieCap(5)).toBe(120);
    expect(zombieCap(10)).toBe(140);
  });

  test('caps at 1000', () => {
    expect(zombieCap(1000)).toBe(1000);
    expect(zombieCap(225)).toBe(1000);
  });

  test('spawn interval shrinks with time but stays bounded', () => {
    expect(spawnInterval(0)).toBeCloseTo(0.16, 5);
    expect(spawnInterval(120)).toBeCloseTo(0.08, 5);
    expect(spawnInterval(1000)).toBe(0.08);
  });

  test('spawn batch is larger early (below half cap)', () => {
    const early = spawnBatch(0, 0, 30);
    expect(early).toBeGreaterThanOrEqual(8);
  });

  test('density ramps from 0 to 1 over 120s', () => {
    expect(spawnDensity(0)).toBe(0);
    expect(spawnDensity(60)).toBe(0.5);
    expect(spawnDensity(240)).toBe(1);
  });
});