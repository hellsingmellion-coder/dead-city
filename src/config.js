export const SAVE_KEY = 'deadCitySaveV1';

// Most squad bots the player can own at once.
export const BOT_MAX = 8;

export const WEAPONS = [
  { id:'pistol', name:'M1911 PISTOL', short:'M1911', cls:'SIDEARM', unlock:0, damage:30, rpm:310, mag:12, reserve:Infinity, reload:1.25, spread:0.012, pellets:1, auto:false, recoil:0.9, range:90, crit:0.15, sound:'pistol', twoHand:false },
  { id:'shotgun', name:'M870 BREACHER', short:'M870', cls:'SHOTGUN', unlock:20, damage:15, rpm:82, mag:6, reserve:42, reload:2.3, spread:0.055, pellets:8, auto:false, recoil:3.2, range:38, crit:0.1, sound:'shotgun', twoHand:true },
  { id:'smg', name:'VECTOR SMG', short:'VECTOR', cls:'SUBMACHINE GUN', unlock:50, damage:16, rpm:840, mag:32, reserve:224, reload:1.6, spread:0.018, pellets:1, auto:true, recoil:0.25, range:65, crit:0.12, sound:'smg', twoHand:true },
  { id:'rifle', name:'AR-15 PATROL', short:'AR-15', cls:'ASSAULT RIFLE', unlock:100, damage:25, rpm:620, mag:30, reserve:210, reload:1.85, spread:0.013, pellets:1, auto:true, recoil:1.0, range:110, crit:0.16, sound:'rifle', twoHand:true },
  { id:'sniper', name:'M24 HUNTER', short:'M24', cls:'SNIPER RIFLE', unlock:175, damage:180, rpm:46, mag:5, reserve:40, reload:2.6, spread:0.002, pellets:1, auto:false, recoil:4.4, range:400, crit:0.4, sound:'sniper', twoHand:true, scope:true },
  { id:'advrifle', name:'KRONOS ACR', short:'ACR', cls:'ADVANCED RIFLE', unlock:250, damage:31, rpm:700, mag:36, reserve:252, reload:1.7, spread:0.009, pellets:1, auto:true, recoil:0.8, range:150, crit:0.2, sound:'advrifle', twoHand:true },
  { id:'lmg', name:'M249 HEAVY', short:'M249', cls:'HEAVY MACHINE GUN', unlock:350, damage:27, rpm:880, mag:100, reserve:400, reload:4.0, spread:0.016, pellets:1, auto:true, recoil:0.5, range:130, crit:0.1, sound:'lmg', twoHand:true },
  { id:'rocket', name:'RPG-7 WARHEAD', short:'RPG-7', cls:'EXPLOSIVE', unlock:500, damage:220, rpm:35, mag:1, reserve:12, reload:2.9, spread:0.03, pellets:1, auto:false, recoil:6, range:300, crit:0, sound:'rocket', twoHand:true, explosive:true }
];

export const UPGRADES = [
  { id:'move_speed', cat:'MOVEMENT', name:'SPRINTER', icon:'»', desc:'+7% movement speed per rank.', max:5, cost:[4,6,9,13,18] },
  { id:'move_stamina', cat:'MOVEMENT', name:'CONDITIONING', icon:'◒', desc:'+18 stamina and faster recovery.', max:4, cost:[4,7,10,14] },
  { id:'move_jump', cat:'MOVEMENT', name:'PARKOUR', icon:'↑', desc:'+10% jump height and softer landings.', max:3, cost:[4,8,14] },
  { id:'move_eff', cat:'MOVEMENT', name:'LIGHT FEET', icon:'≈', desc:'-14% sprint stamina drain per rank.', max:4, cost:[4,7,10,14] },
  { id:'move_dodge', cat:'MOVEMENT', name:'EVASION', icon:'◈', desc:'Unlock dodge roll. Ranks cut its cooldown and add invulnerability.', max:3, cost:[8,12,20] },
  { id:'move_ads', cat:'MOVEMENT', name:'CQC STANCE', icon:'⊹', desc:'+12% movement speed while aiming per rank.', max:3, cost:[5,9,15] },
  { id:'move_noise', cat:'MOVEMENT', name:'SOFT STEP', icon:'☾', desc:'Gunshots draw the dead from 20% less distance per rank.', max:2, cost:[5,10] },
  { id:'combat_damage', cat:'COMBAT', name:'BALLISTICS', icon:'✕', desc:'+12% weapon damage per rank.', max:5, cost:[4,6,9,13,18] },
  { id:'combat_acc', cat:'COMBAT', name:'STEADY HANDS', icon:'◎', desc:'-18% weapon spread per rank.', max:3, cost:[4,8,14] },
  { id:'combat_recoil', cat:'COMBAT', name:'BRAKE', icon:'⌄', desc:'-18% recoil per rank.', max:3, cost:[4,8,14] },
  { id:'combat_reload', cat:'COMBAT', name:'FAST HANDS', icon:'↻', desc:'-12% reload time per rank.', max:4, cost:[4,7,10,14] },
  { id:'combat_crit', cat:'COMBAT', name:'WEAK POINTS', icon:'✦', desc:'+5% critical chance per rank.', max:4, cost:[4,8,13,20] },
  { id:'combat_mag', cat:'COMBAT', name:'DEEP POCKETS', icon:'▤', desc:'+15% magazine capacity per rank.', max:3, cost:[4,8,14] },
  { id:'combat_head', cat:'COMBAT', name:'HEADS UP', icon:'☩', desc:'+15% headshot damage per rank.', max:3, cost:[5,9,15] },
  { id:'combat_fire', cat:'COMBAT', name:'HAIR TRIGGER', icon:'⏵', desc:'+10% fire rate per rank.', max:3, cost:[6,10,16] },
  { id:'combat_impact', cat:'COMBAT', name:'STOPPING POWER', icon:'⌸', desc:'Bullets stagger the dead more often.', max:3, cost:[5,9,14] },
  { id:'surv_health', cat:'SURVIVAL', name:'IRON BLOOD', icon:'✚', desc:'+20 maximum health per rank.', max:5, cost:[4,6,9,13,18] },
  { id:'surv_regen', cat:'SURVIVAL', name:'CLOTTING', icon:'∿', desc:'+0.4 health regeneration per second.', max:4, cost:[4,8,13,18] },
  { id:'surv_armor', cat:'SURVIVAL', name:'BODY ARMOR', icon:'▣', desc:'-6% damage taken per rank.', max:4, cost:[7,9,13,19] },
  { id:'surv_stamina', cat:'SURVIVAL', name:'SECOND WIND', icon:'◉', desc:'+15 maximum stamina per rank.', max:4, cost:[4,7,10,14] },
  { id:'surv_heal', cat:'SURVIVAL', name:'FIELD MEDIC', icon:'✛', desc:'Unlock the medkit ability. Rank up to heal more and recharge faster.', max:3, cost:[8,13,19] },
  { id:'surv_grit', cat:'SURVIVAL', name:'HARD SHELL', icon:'⛨', desc:'+0.1s between the hits you take from the crowd.', max:3, cost:[5,9,14] },
  { id:'surv_blood', cat:'SURVIVAL', name:'BLOODLUST', icon:'❣', desc:'Heal 3 health per kill for each rank.', max:3, cost:[6,11,17] },
  { id:'spec_melee', cat:'SPECIAL', name:'EXECUTIONER', icon:'⌁', desc:'+45% melee damage. Higher ranks add a finishing blow.', max:4, cost:[4,8,13,19] },
  { id:'spec_slide', cat:'SPECIAL', name:'POWER SLIDE', icon:'→', desc:'Unlock a sprint slide that moves fast and ducks under attacks.', max:2, cost:[8,13] },
  { id:'spec_rage', cat:'SPECIAL', name:'ADRENALINE', icon:'⚡', desc:'Unlock RAGE: a temporary speed and damage boost.', max:3, cost:[8,13,19] },
  { id:'spec_shock', cat:'SPECIAL', name:'SHOCKWAVE', icon:'◬', desc:'Unlock PULSE: blast nearby zombies and stagger them.', max:3, cost:[12,19,27] },
  { id:'spec_shockdmg', cat:'SPECIAL', name:'OVERCHARGE', icon:'⌁', desc:'+45% PULSE damage per rank.', max:3, cost:[7,12,18] },
  { id:'squad_slot', cat:'SQUAD', name:'RECRUIT', icon:'☗', desc:'Buy one armed bot. Bots follow you and shoot the dead.', max:BOT_MAX, cost:[14,24,38,55,75,98,125,155,190] },
  { id:'squad_damage', cat:'SQUAD', name:'MARKSMAN', icon:'✕', desc:'+20% squad weapon damage per rank.', max:4, cost:[8,13,19,27] },
  { id:'squad_rate', cat:'SQUAD', name:'SUPPRESSION', icon:'≡', desc:'+15% squad fire rate per rank.', max:3, cost:[8,13,19] },
  { id:'squad_range', cat:'SQUAD', name:'OVERWATCH', icon:'⤢', desc:'+20% squad engage range per rank.', max:3, cost:[6,11,17] }
];

export const ZOMBIE_TYPES = {
  normal:   { name:'WALKER',    hp:75,  speed:2.15, damage:5,  reach:1.25, scale:1.0,  weight:0.52, xp:1, armor:0,    attackRate:1.9, color:0x6c7f56, variant:0 },
  runner:   { name:'RUNNER',    hp:52,  speed:4.5,  damage:4,  reach:1.2,  scale:0.96, weight:0.18, xp:1, armor:0,    attackRate:1.4, color:0x8a5a4a, variant:1 },
  armored:  { name:'ARMORED',   hp:240, speed:1.7,  damage:8,  reach:1.35, scale:1.06, weight:0.12, xp:2, armor:0.38, attackRate:2.2, color:0x4c5a52, variant:2 },
  brute:    { name:'BRUTE',     hp:460, speed:1.75, damage:12, reach:1.6,  scale:1.38, weight:0.08, xp:3, armor:0.12, attackRate:2.4, color:0x7b4b3c, variant:3 },
  crawler:  { name:'CRAWLER',   hp:44,  speed:1.5,  damage:3,  reach:1.15, scale:0.8,  weight:0.11, xp:1, armor:0,    attackRate:1.2, color:0x5f6a46, variant:4 },
  spitter:  { name:'SPITTER',   hp:95,  speed:2.0,  damage:7,  reach:1.3,  scale:0.98, weight:0.07, xp:2, armor:0,    attackRate:2.6, color:0x556b3f, variant:5, ranged:true },
  bloater:  { name:'BLOATER',   hp:120, speed:1.5,  damage:9,  reach:1.4,  scale:1.14, weight:0.05, xp:2, armor:0,    attackRate:2.8, color:0x6f7a32, variant:3, explodes:true },
  boss:     { name:'THE GOLIATH', hp:2600, speed:2.3, damage:20, reach:2.2, scale:2.0, weight:0, xp:20, armor:0.25, attackRate:2.4, color:0x5a3a32, variant:6 }
};

export const BASE_STATS = {
  maxHealth:160, maxStamina:100, moveSpeed:5.0, sprintSpeed:8.6, aimMoveMul:0.55,
  jump:6.3, gravity:20, staminaDrain:16, staminaRegen:15,
  damageMul:1, spreadMul:1, recoilMul:1, reloadMul:1, critBonus:0, magMul:1,
  armor:0, regen:0.6, meleeMul:1,
  hitGap:0.6, headMul:1, fireRateMul:1, noiseMul:1, lifesteal:0,
  staggerChance:0, shockDamage:90, botRange:46,
  dodgeUnlocked:false, slideUnlocked:false, rageUnlocked:false, shockUnlocked:false, healUnlocked:false,
  slideBoost:1, slideTime:0.75,
  dodgeCooldown:4, rageCooldown:32, shockCooldown:22, healCooldown:48,
  rageDuration:8, shockRadius:7.5, healAmount:45,
  botCount:0, botDamageMul:1, botRateMul:1
};

export function computeStats(levels){
  const s = { ...BASE_STATS };
  const lv = (id) => levels?.[id] || 0;
  s.moveSpeed *= 1 + 0.07 * lv('move_speed');
  s.sprintSpeed *= 1 + 0.05 * lv('move_speed');
  s.maxStamina += 18 * lv('move_stamina') + 15 * lv('surv_stamina');
  s.staminaRegen += 1.5 * lv('move_stamina');
  s.jump *= 1 + 0.10 * lv('move_jump');
  s.staminaDrain *= Math.max(0.4, 1 - 0.14 * lv('move_eff'));
  s.dodgeUnlocked = lv('move_dodge') > 0;
  s.dodgeCooldown = Math.max(1.4, 4.2 - 0.8 * lv('move_dodge'));
  s.damageMul += 0.12 * lv('combat_damage');
  s.spreadMul = Math.max(0.25, 1 - 0.18 * lv('combat_acc'));
  s.recoilMul = Math.max(0.3, 1 - 0.18 * lv('combat_recoil'));
  s.reloadMul = Math.max(0.5, 1 - 0.12 * lv('combat_reload'));
  s.critBonus = 0.05 * lv('combat_crit');
  s.magMul += 0.15 * lv('combat_mag');
  s.maxHealth += 20 * lv('surv_health');
  s.regen += 0.4 * lv('surv_regen');
  s.armor = Math.min(0.6, 0.06 * lv('surv_armor'));
  s.aimMoveMul *= 1 + 0.12 * lv('move_ads');
  s.noiseMul = Math.max(0.4, s.noiseMul - 0.20 * lv('move_noise'));
  s.headMul += 0.15 * lv('combat_head');
  s.fireRateMul += 0.10 * lv('combat_fire');
  s.staggerChance += 0.22 * lv('combat_impact');
  s.hitGap += 0.1 * lv('surv_grit');
  s.lifesteal += 3 * lv('surv_blood');
  s.shockDamage *= 1 + 0.45 * lv('spec_shockdmg');
  s.botRange *= 1 + 0.20 * lv('squad_range');
  s.healUnlocked = lv('surv_heal') > 0;
  s.healAmount += 20 * (lv('surv_heal') - 1);
  s.healCooldown = Math.max(20, 48 - 9 * lv('surv_heal'));
  s.meleeMul += 0.45 * lv('spec_melee');
  s.slideUnlocked = lv('spec_slide') > 0;
  s.slideBoost = 1 + 0.25 * Math.max(0, lv('spec_slide') - 1);
  s.slideTime = 0.75 + 0.2 * Math.max(0, lv('spec_slide') - 1);
  s.rageUnlocked = lv('spec_rage') > 0;
  s.rageDuration += 3 * lv('spec_rage');
  s.shockUnlocked = lv('spec_shock') > 0;
  s.shockRadius += 1.4 * lv('spec_shock');
  s.botCount = Math.min(BOT_MAX, lv('squad_slot'));
  s.botDamageMul += 0.20 * lv('squad_damage');
  s.botRateMul += 0.15 * lv('squad_rate');
  return s;
}

export const MISSIONS = [
  { id:'m1', name:'FIRST BLOOD', desc:'Put down 10 of the dead to prove you can survive.', type:'kill', target:10, reward:{points:8, ammo:0.4} },
  { id:'m2', name:'MEDICINE RUN', desc:'Reach the hospital on the east side and take the medical cache.', type:'reach', target:1, loc:{x:165, z:-132, r:14, label:'ST. MARY HOSPITAL'}, reward:{points:10, health:60} },
  { id:'m3', name:'THIN THE HORDE', desc:'The streets are filling up. Eliminate 25 more hostiles.', type:'kill', target:25, reward:{points:12, ammo:0.5} },
  { id:'m4', name:'HOLD THE LINE', desc:'Survive 45 seconds inside the police precinct barricade.', type:'survive', duration:45, loc:{x:55, z:-248, r:20, label:'9TH PRECINCT'}, reward:{points:18, ammo:0.8} },
  { id:'m5', name:'THE GOLIATH', desc:'A massive infected is stalking the mall. Put it down.', type:'boss', target:1, loc:{x:275, z:184, r:24, label:'GREYSTONE MALL'}, reward:{points:30, ammo:1.0} },
  { id:'m6', name:'LAST LIGHT', desc:'Reach the old water tower in the park. Find a way out.', type:'reach', target:1, loc:{x:-275, z:250, r:16, label:'GREENWOOD PARK'}, reward:{points:24, ammo:0.8} }
];

export const SETTINGS = { sensitivity: 0.0022, invertY: false, quality: 'high', autoQuality: true, volume: 0.5, ambientVolume: 1.0, muted: false };
