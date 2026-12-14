// Pure game formulas. No browser or Three.js dependencies, so they can be
// unit-tested and shared between the game and the tests.

// Weapons bots can carry (one per bot, cycling). Excludes the rocket launcher.
export const BOT_WEAPONS = ['rifle', 'smg', 'shotgun', 'sniper', 'advrifle', 'lmg', 'pistol'];

export function botWeaponForIndex(index) {
  return BOT_WEAPONS[index % BOT_WEAPONS.length];
}

// Horde cap grows with play time: start 100, +4 per second, hard cap 1000.
export function zombieCap(playTime, capMax = 1000, start = 100, perSecond = 4) {
  return Math.min(capMax, start + Math.floor(playTime / (1 / perSecond)));
}

// Spawn cadence and batch size grow with play time (0..1 over 120s).
export function spawnDensity(playTime) {
  return Math.min(1, playTime / 120);
}

export function spawnInterval(playTime) {
  const density = spawnDensity(playTime);
  return Math.max(0.08, 0.16 - density * 0.08);
}

export function spawnBatch(playTime, aliveCount, max) {
  const density = spawnDensity(playTime);
  const big = aliveCount < max * 0.5;
  return big ? 32 + Math.floor(density * 24) : 16 + Math.floor(density * 16);
}