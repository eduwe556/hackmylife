/* ============================================================
   HackMyLife — State, Save/Load, Energy, Heat, XP, Quests
   ============================================================ */

const SAVE_KEY = "hackmylife_save_v2";

const DEFAULT_STATE = {
  points: 0,
  xp: 0,
  level: 1,
  energy: 100,
  lastEnergyAt: Date.now(),
  heat: 0,
  lastHeatAt: Date.now(),
  lastLoginDate: null,
  pendingDaily: 0,
  tutorialSeen: false,
  completedMissions: [],
  completedStories: [],
  helpUses: {},
  questProgress: {},
  claimedQuests: [],
  commandRuns: 0,
  settings: { music: true, sfx: true },
  readMail: [],
  linusUnlocked: false,
  achievements: [],
  dailyChallengeDate: null,
  operatorName: "OPERATOR",
  ownedTools: [],
};

let STATE = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { ...DEFAULT_STATE, settings: { ...DEFAULT_STATE.settings } };
    const parsed = JSON.parse(raw);
    const merged = {
      ...DEFAULT_STATE,
      ...parsed,
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
    };
    if (!Array.isArray(merged.ownedTools)) merged.ownedTools = [];
    if (merged.heat >= 100) merged.heat = 99;
    return merged;
  } catch {
    return { ...DEFAULT_STATE, settings: { ...DEFAULT_STATE.settings } };
  }
}

function saveState() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(STATE)); } catch {}
}

function wipeState() {
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  location.reload();
}

/* ---------- ENERGY ---------- */
function tickEnergy() {
  const max = GAME_DATA.energy.max;
  if (STATE.energy >= max) {
    STATE.lastEnergyAt = Date.now();
    return;
  }
  const ratePerMs = GAME_DATA.energy.regenPerHour / 3600000;
  const elapsed = Date.now() - STATE.lastEnergyAt;
  const gained = Math.floor(elapsed * ratePerMs);
  if (gained > 0) {
    STATE.energy = Math.min(max, STATE.energy + gained);
    STATE.lastEnergyAt = Date.now();
    saveState();
  }
}

function energyTimeToFullMs() {
  const max = GAME_DATA.energy.max;
  if (STATE.energy >= max) return 0;
  const missing = max - STATE.energy;
  const perMs = GAME_DATA.energy.regenPerHour / 3600000;
  return Math.ceil(missing / perMs);
}

/* ---------- HEAT COOLDOWN (Safe House doubles rate) ---------- */
function heatCooldownPerHour() {
  const mult = (STATE.ownedTools || []).includes("safehouse") ? 2 : 1;
  return GAME_DATA.heatCooldownPerHour * mult;
}

function tickHeat() {
  if (STATE.heat <= 0) {
    STATE.lastHeatAt = Date.now();
    return;
  }
  const perMs = heatCooldownPerHour() / 3600000;
  const elapsed = Date.now() - STATE.lastHeatAt;
  const reduced = Math.floor(elapsed * perMs);
  if (reduced > 0) {
    STATE.heat = Math.max(0, STATE.heat - reduced);
    STATE.lastHeatAt = Date.now();
    saveState();
  }
}

function heatTimeToZeroMs() {
  if (STATE.heat <= 0) return 0;
  const perMs = heatCooldownPerHour() / 3600000;
  return Math.ceil(STATE.heat / perMs);
}

/* ---------- BUSTED CHECK ---------- */
function checkBusted() {
  if (STATE.heat < 100) return null;
  const xpLoss = Math.floor(STATE.xp * 0.5);
  const ptsLoss = Math.floor(STATE.points * 0.25);
  STATE.xp = Math.max(0, STATE.xp - xpLoss);
  STATE.points = Math.max(0, STATE.points - ptsLoss);
  STATE.heat = GAME_DATA.bustHeatReset;
  STATE.lastHeatAt = Date.now();
  saveState();
  return { xpLoss, ptsLoss };
}

/* ---------- POINTS ---------- */
function addPoints(n) { STATE.points += n; saveState(); }
function spendPoints(n) {
  if (STATE.points < n) return false;
  STATE.points -= n; saveState(); return true;
}

/* ---------- XP / LEVEL ---------- */
function xpForNext() {
  if (STATE.level >= GAME_DATA.maxLevel) return Infinity;
  return STATE.level * GAME_DATA.xpPerLevel;
}

function addXp(n) {
  if (STATE.level >= GAME_DATA.maxLevel) return;
  STATE.xp += n;
  while (STATE.level < GAME_DATA.maxLevel && STATE.xp >= xpForNext()) {
    STATE.xp -= xpForNext();
    STATE.level += 1;
    emitEvent("level_up", STATE.level);
  }
  saveState();
}

/* ---------- DAILY LOGIN ---------- */
function checkDaily() {
  const today = new Date().toISOString().slice(0, 10);
  if (STATE.lastLoginDate !== today) {
    STATE.lastLoginDate = today;
    STATE.pendingDaily = GAME_DATA.dailyPoints;
    saveState();
    return true;
  }
  return false;
}

function claimDaily() {
  if (STATE.pendingDaily <= 0) return 0;
  const n = STATE.pendingDaily;
  STATE.pendingDaily = 0;
  saveState();
  return n;
}

/* ---------- EVENTS + QUESTS ---------- */
function emitEvent(name, data) {
  bumpQuests(name, data);
}

function bumpQuests(event) {
  if (event === "level_up") return;
  GAME_DATA.quests.forEach(q => {
    if (q.event !== event) return;
    STATE.questProgress[q.id] = (STATE.questProgress[q.id] || 0) + 1;
  });
  saveState();
}

function questProgress(q) {
  if (q.event === "level_up") return Math.min(q.target, STATE.level);
  return Math.min(q.target, STATE.questProgress[q.id] || 0);
}

function questClaimable(q) {
  if (STATE.claimedQuests.includes(q.id)) return false;
  if (q.event === "level_up") return STATE.level >= q.target;
  return (STATE.questProgress[q.id] || 0) >= q.target;
}

function claimQuest(q) {
  if (!questClaimable(q)) return 0;
  STATE.claimedQuests.push(q.id);
  saveState();
  return q.rewardPoints;
}