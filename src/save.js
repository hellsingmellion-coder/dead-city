// Save data pack and validation. Kept free of DOM code so it can be tested.
export const SAVE_VERSION = 2;

function num(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

// Build the save object from the live game state.
export function packSave(game) {
  return {
    version: SAVE_VERSION,
    kills: Math.max(0, Math.floor(num(game.kills))),
    points: Math.max(0, Math.floor(num(game.points))),
    levels: game.levels && typeof game.levels === 'object' ? { ...game.levels } : {},
    pointCounter: Math.max(0, Math.floor(num(game.pointCounter))),
    missionIndex: Math.max(0, Math.floor(num(game.missions?.index))),
    missionProgress: Math.max(0, num(game.missions?.progress)),
    weapon: Math.max(0, Math.floor(num(game.weapons?.current))),
    health: Math.max(1, num(game.player?.health, 100)),
    x: num(game.player?.pos?.x),
    y: num(game.player?.pos?.y),
    z: num(game.player?.pos?.z),
    yaw: num(game.player?.camYaw),
    ammoStates: (game.weapons?.states || []).map(s => ({
      mag: Math.max(0, Math.floor(num(s.mag))),
      reserve: s.reserve === Infinity ? -1 : Math.max(0, Math.floor(num(s.reserve)))
    })),
    savedAt: Date.now()
  };
}

// Parse a stored string. Returns null for missing or broken data.
export function parseSave(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let s;
  try { s = JSON.parse(raw); } catch (e) { return null; }
  if (!s || typeof s !== 'object') return null;
  if (!Number.isFinite(s.kills)) return null;
  // Older saves had no version; fill the missing fields with safe defaults.
  return {
    ...s,
    version: num(s.version, 1),
    kills: Math.max(0, Math.floor(s.kills)),
    points: Math.max(0, Math.floor(num(s.points))),
    levels: s.levels && typeof s.levels === 'object' ? s.levels : {},
    pointCounter: Math.max(0, Math.floor(num(s.pointCounter))),
    missionIndex: Math.max(0, Math.floor(num(s.missionIndex))),
    missionProgress: Math.max(0, num(s.missionProgress)),
    weapon: Math.max(0, Math.floor(num(s.weapon))),
    x: Number.isFinite(s.x) ? s.x : null,
    y: Number.isFinite(s.y) ? s.y : null,
    z: Number.isFinite(s.z) ? s.z : null,
    yaw: Number.isFinite(s.yaw) ? s.yaw : null,
    ammoStates: Array.isArray(s.ammoStates) ? s.ammoStates : null
  };
}

export function saveLabel(save) {
  if (!save || !save.kills) return 'NEW SURVIVOR';
  return `${save.kills} KILLS · ${save.points || 0} PT`;
}
