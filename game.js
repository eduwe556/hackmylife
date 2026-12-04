/* ============================================================
   HackMyLife — Boot, Desktop, Apps, Terminal
   ============================================================ */

/* ---------- BOOT ---------- */
const bootScreen   = document.getElementById("boot-screen");
const bootLogEl    = document.getElementById("boot-log");
const titleEl      = document.getElementById("game-title");
const loadingSec   = document.getElementById("loading-section");
const loadingBar   = document.getElementById("loading-bar");
const tipEl        = document.getElementById("tip-text");
const startPrompt  = document.getElementById("start-prompt");

const SEGMENTS = 12;
const LOAD_TIME_MS = 2600;
const TIP_INTERVAL_MS = 1400;
const BOOT_LINE_DELAY = 280;

let tipIndex = -1, tipTimer = null;

function buildLoadingBar() {
  loadingBar.innerHTML = "";
  for (let i = 0; i < SEGMENTS; i++) {
    const s = document.createElement("div");
    s.className = "seg";
    loadingBar.appendChild(s);
  }
}

function fillLoadingBar() {
  const segs = loadingBar.querySelectorAll(".seg");
  const step = LOAD_TIME_MS / SEGMENTS;
  segs.forEach((s, i) => setTimeout(() => s.classList.add("filled"), i * step));
}

function nextTip() {
  tipEl.style.opacity = 0;
  setTimeout(() => {
    let newIdx;
    do {
      newIdx = Math.floor(Math.random() * GAME_DATA.tips.length);
    } while (newIdx === tipIndex && GAME_DATA.tips.length > 1);
    tipIndex = newIdx;
    tipEl.textContent = GAME_DATA.tips[tipIndex];
    tipEl.style.opacity = 1;
  }, 250);
}

function runBoot() {
  let i = 0;
  function next() {
    if (i >= GAME_DATA.bootLines.length) {
      setTimeout(() => {
        titleEl.classList.add("revealed");
        setTimeout(() => {
          loadingSec.classList.add("revealed");
          nextTip();
          tipTimer = setInterval(nextTip, TIP_INTERVAL_MS);
          fillLoadingBar();
          setTimeout(doneBoot, LOAD_TIME_MS + 400);
        }, 400);
      }, 200);
      return;
    }
    bootLogEl.textContent += GAME_DATA.bootLines[i] + "\n";
    i++;
    setTimeout(next, BOOT_LINE_DELAY);
  }
  next();
}

function doneBoot() {
  clearInterval(tipTimer);
  startPrompt.classList.remove("hidden");
  startPrompt.focus({ preventScroll: true });
}

function enterGame() {
  AudioSys.unlock();
  AudioSys.click();
  bootScreen.classList.add("fade-out");
  setTimeout(() => {
    bootScreen.classList.add("hidden");
    showDesktop();
  }, 500);
}

/* ---------- DESKTOP ---------- */
function showDesktop() {
  document.getElementById("desktop").classList.remove("hidden");
  document.getElementById("app-window").classList.add("hidden");
  tickEnergy();
  tickHeat();
  updateDesktopHud();
  startClock();
  bindDesktop();
  checkDaily();
  if (STATE.pendingDaily > 0) {
    setTimeout(() => toast(`Daily reward ready: +${STATE.pendingDaily} ◈ in Rewards`), 900);
  }
  setInterval(() => { tickEnergy(); tickHeat(); updateDesktopHud(); }, 5000);

  if (!STATE.tutorialSeen && STATE.readMail.length === 0) {
    setTimeout(() => startTour(), 700);
  }
}

function updateDesktopHud() {
  document.getElementById("desktop-points").textContent = `◈ ${STATE.points}`;
  const unread = GAME_DATA.mail.filter(m => !STATE.readMail.includes(m.id)).length;
  const badge = document.getElementById("mail-badge");
  if (unread > 0) { badge.textContent = unread; badge.classList.remove("hidden"); }
  else badge.classList.add("hidden");
}

function startClock() {
  const tick = () => {
    const d = new Date();
    const h = String(d.getHours()).padStart(2, "0");
    const m = String(d.getMinutes()).padStart(2, "0");
    document.getElementById("desktop-clock").textContent = `${h}:${m}`;
  };
  tick();
  setInterval(tick, 30000);
}

function bindDesktop() {
  document.querySelectorAll(".desk-icon").forEach(btn => {
    btn.addEventListener("click", () => {
      AudioSys.click();
      openApp(btn.dataset.app);
    });
  });
}

/* ---------- POINT ANIMATION ---------- */
let isAnimatingPoints = false;

function animateCount(el, from, to, duration, prefix = "") {
  const start = performance.now();
  const diff = to - from;
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = Math.round(from + diff * eased);
    el.textContent = prefix + val;
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function showFloatingPoints(n, anchorEl) {
  if (!anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "floating-points";
  el.textContent = `+${n} ◈`;
  el.style.left = (rect.left + rect.width / 2) + "px";
  el.style.top = rect.top + "px";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}

function awardPoints(n) {
  if (n <= 0) return;
  const from = STATE.points;
  STATE.points += n;
  saveState();

  const duration = Math.min(1600, 450 + n * 40);

  const targets = [
    document.getElementById("desktop-points"),
    document.getElementById("points-badge"),
  ].filter(el => el);

  if (targets.length > 0) {
    isAnimatingPoints = true;
    targets.forEach(el => animateCount(el, from, STATE.points, duration, "◈ "));
    setTimeout(() => {
      isAnimatingPoints = false;
      updateHud();
    }, duration + 120);
  }

  AudioSys.coins(n);

  const pill = document.getElementById("desktop-points");
  if (pill && pill.offsetParent !== null) showFloatingPoints(n, pill);
}

/* ---------- TOOL EFFECT HELPERS ---------- */
function realEnergyCost(cmdDef) {
  const mult = (STATE.ownedTools || []).includes("burner") ? 0.85 : 1;
  return Math.max(0, Math.round(cmdDef.energy * mult));
}

function realHeatGain(difficulty) {
  const mult = (STATE.ownedTools || []).includes("vpn") ? 0.75 : 1;
  return Math.round((difficulty || 2) * (GAME_DATA.heatPerDifficulty || 3) * mult);
}

function realXpGain(xp) {
  const mult = (STATE.ownedTools || []).includes("botnet") ? 1.25 : 1;
  return Math.round(xp * mult);
}

/* ---------- MISSION HELPERS ---------- */
function estimatedEnergy(s) {
  return s.requiredSteps.reduce((sum, step) => {
    const c = GAME_DATA.commands.find(c => c.id === step);
    return sum + (c ? realEnergyCost(c) : 0);
  }, 0);
}

function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function substIP(text) {
  const ip = currentMission?.ip || "<ip>";
  return String(text).replace(/<ip>|\{ip\}/gi, ip);
}

function cleanArg(s) {
  return String(s)
    .replace(/[\u2018\u2019\u201C\u201D]/g, "")
    .replace(/[<>"'`]/g, "")
    .trim()
    .replace(/[.,;:]+$/g, "")
    .trim();
}

function getRank() {
  const ranks = GAME_DATA.ranks;
  let r = ranks[0];
  for (const rank of ranks) {
    if (STATE.level >= rank.minLevel) r = rank;
  }
  return r;
}

function getDailyChallenge() {
  const today = new Date().toISOString().slice(0, 10);
  const seed = today.split("-").reduce((a, b) => a + parseInt(b, 10), 0);
  const idx = seed % GAME_DATA.missions.length;
  const base = GAME_DATA.missions[idx];
  return {
    ...base,
    id: "daily_" + today,
    title: "DAILY: " + base.title,
    brief: "Today's special job. Rotates at midnight.",
    difficulty: Math.min(5, base.difficulty + 1),
    rewardPoints: base.rewardPoints * 3,
    rewardXp: base.rewardXp * 2,
    timeLimit: (base.timeLimit || 90) + 20,
    isDaily: true,
  };
}

function checkAchievements() {
  if (!STATE.achievements) STATE.achievements = [];
  let delay = 0;
  GAME_DATA.achievements.forEach(a => {
    if (STATE.achievements.includes(a.id)) return;
    try {
      if (a.check(STATE)) {
        STATE.achievements.push(a.id);
        saveState();
        const title = a.title;
        setTimeout(() => {
          toast(`🏆 ${title} — unlocked!`, 3000);
          AudioSys.success();
        }, delay);
        delay += 3200;
      }
    } catch {}
  });
}

/* ---------- REWARDS BADGE ---------- */
function getClaimableRewardsCount() {
  let count = 0;
  if (STATE.pendingDaily > 0) count++;
  GAME_DATA.quests.forEach(q => {
    if (questClaimable(q)) count++;
  });
  return count;
}

function updateRewardsBadge() {
  const badge = document.getElementById("rewards-badge");
  if (!badge) return;
  const count = getClaimableRewardsCount();
  if (count > 0) {
    badge.textContent = count;
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
}

/* ---------- TUTORIAL TOUR ---------- */
let tourIndex = 0;

function startTour() {
  tourIndex = 0;
  showTourStep();
}

function showTourStep() {
  const steps = GAME_DATA.tutorialTour;
  if (tourIndex >= steps.length) { endTour(); return; }

  const step = steps[tourIndex];
  const target = document.querySelector(step.target);
  if (!target) { tourIndex++; showTourStep(); return; }

  const rect = target.getBoundingClientRect();
  const overlay = document.getElementById("tutorial-overlay");
  const bubble = document.getElementById("tut-bubble");
  const arrow = document.getElementById("tut-arrow");
  const stepEl = document.getElementById("tut-step");
  const textEl = document.getElementById("tut-text");

  overlay.classList.remove("hidden");
  stepEl.textContent = `${tourIndex + 1} / ${steps.length}`;
  textEl.textContent = step.text;

  const bubbleW = 260;
  const bubbleH = 160;
  let bx, by, arrowX, arrowY, arrowRotate;

  if (step.place === "right") {
    bx = rect.right + 20;
    by = rect.top + rect.height / 2 - bubbleH / 2;
    arrowX = rect.right + 6;
    arrowY = rect.top + rect.height / 2 - 12;
    arrowRotate = -90;
  } else {
    bx = rect.left + rect.width / 2 - bubbleW / 2;
    by = rect.bottom + 20;
    arrowX = rect.left + rect.width / 2 - 12;
    arrowY = rect.bottom + 6;
    arrowRotate = 0;
  }

  bx = Math.max(10, Math.min(window.innerWidth - bubbleW - 10, bx));
  by = Math.max(10, Math.min(window.innerHeight - bubbleH - 10, by));

  bubble.style.left = bx + "px";
  bubble.style.top = by + "px";
  arrow.style.left = arrowX + "px";
  arrow.style.top = arrowY + "px";
  arrow.style.transform = `rotate(${arrowRotate}deg)`;

  document.querySelectorAll(".tut-highlight").forEach(e => e.classList.remove("tut-highlight"));
  target.classList.add("tut-highlight");
}

function endTour() {
  document.getElementById("tutorial-overlay").classList.add("hidden");
  document.querySelectorAll(".tut-highlight").forEach(e => e.classList.remove("tut-highlight"));
  STATE.tutorialSeen = true;
  saveState();
}

document.addEventListener("click", (e) => {
  if (e.target.id === "tut-next") { AudioSys.click(); tourIndex++; showTourStep(); }
  if (e.target.id === "tut-skip") { AudioSys.click(); endTour(); }
});

window.addEventListener("resize", () => {
  if (!document.getElementById("tutorial-overlay").classList.contains("hidden")) showTourStep();
});

/* ---------- APP WINDOW ---------- */
function openApp(name) {
  const win = document.getElementById("app-window");
  const body = document.getElementById("win-body");
  const title = document.getElementById("win-title");

  document.getElementById("desktop").classList.add("hidden");
  win.classList.remove("hidden");
  body.innerHTML = "";

  if (name === "mail") { title.textContent = "HackMyMail"; renderMailApp(body); }
  else if (name === "linus") { title.textContent = "HackMyLinus"; renderLinusApp(body); }
  else if (name === "market") { title.textContent = "Black Market"; renderBlackMarket(body); }
  else if (name === "credits") { title.textContent = "Credits"; renderCredits(body); }
  else if (name === "settings") { title.textContent = "Settings"; renderSettings(body); }
}

function closeApp() {
  AudioSys.click();
  stopMatrix();
  document.getElementById("app-window").classList.add("hidden");
  document.getElementById("desktop").classList.remove("hidden");
  updateDesktopHud();
}

/* ---------- MAIL APP ---------- */
function renderMailApp(body) {
  const list = document.createElement("div");
  list.className = "mail-list";
  const sorted = [...GAME_DATA.mail].sort((a, b) => {
    const au = STATE.readMail.includes(a.id) ? 1 : 0;
    const bu = STATE.readMail.includes(b.id) ? 1 : 0;
    return au - bu;
  });
  if (!sorted.length) { body.innerHTML = `<div class="mail-empty">no mail yet.</div>`; return; }
  body.innerHTML = "";
  sorted.forEach(m => {
    const item = document.createElement("div");
    const unread = !STATE.readMail.includes(m.id);
    item.className = "mail-item" + (unread ? " unread" : "");
    item.innerHTML = `
      <div class="mail-from">${escapeHtml(m.from)}</div>
      <div class="mail-subject">${escapeHtml(m.subject)}</div>`;
    item.addEventListener("click", () => {
      AudioSys.click();
      if (!STATE.readMail.includes(m.id)) { STATE.readMail.push(m.id); saveState(); }
      renderMailReader(body, m);
    });
    list.appendChild(item);
  });
  body.appendChild(list);
}

function renderMailReader(body, m) {
  body.innerHTML = `
    <div class="mail-reader">
      <h2>${escapeHtml(m.subject)}</h2>
      <div class="from-line">from: ${escapeHtml(m.from)}</div>
      <div class="body">${escapeHtml(m.body)}</div>
      <button id="mail-back" class="btn ghost" type="button">← BACK</button>
    </div>`;
  document.getElementById("mail-back").addEventListener("click", () => renderMailApp(body));
}

/* ---------- BLACK MARKET APP ---------- */
function renderBlackMarket(body) {
  const owned = STATE.ownedTools || [];

  const wrap = document.createElement("div");
  wrap.className = "market-panel";

  const header = document.createElement("div");
  header.className = "market-header";
  header.innerHTML = `
    <h3>// BLACK MARKET</h3>
    <p>Permanent tools. Buy once, use forever. Paid in ◈.</p>
    <div class="market-balance">balance: ◈ ${STATE.points}</div>`;
  wrap.appendChild(header);

  GAME_DATA.tools.forEach(tool => {
    const has = owned.includes(tool.id);
    const canAfford = STATE.points >= tool.cost;

    const card = document.createElement("div");
    card.className = "card" + (has ? " done" : "");
    card.innerHTML = `
      <div class="card-title">
        <span>${escapeHtml(tool.name)}</span>
        ${has ? '<span class="tag gold">OWNED</span>' : `<span class="tag gold">◈ ${tool.cost}</span>`}
      </div>
      <div class="card-sub">${escapeHtml(tool.desc)}</div>
      <div class="card-meta">
        <span class="tag">${escapeHtml(tool.effect)}</span>
      </div>
      ${has ? "" : `<button class="btn primary" type="button" ${canAfford ? '' : 'disabled'} style="margin-top:.5rem;align-self:flex-start">
        ${canAfford ? 'PURCHASE' : 'NOT ENOUGH ◈'}
      </button>`}`;

    if (!has && canAfford) {
      card.querySelector("button").addEventListener("click", () => {
        if (!spendPoints(tool.cost)) return;
        if (!STATE.ownedTools) STATE.ownedTools = [];
        STATE.ownedTools.push(tool.id);
        saveState();
        AudioSys.success();
        toast(`${tool.name} acquired`);
        updateDesktopHud();
        renderBlackMarket(body);
      });
    }
    wrap.appendChild(card);
  });

  body.innerHTML = "";
  body.appendChild(wrap);
}

/* ---------- CREDITS APP ---------- */
function renderCredits(body) {
  const c = GAME_DATA.credits;
  body.innerHTML = `
    <div class="credits-panel">
      <div class="credits-hero">
        <h1 class="credits-title">HACKMYLIFE</h1>
        <p class="credits-version">${escapeHtml(c.version)}</p>
      </div>
      <div class="credits-block">
        <div class="credits-label">// BUILT BY</div>
        <div class="credits-value">${escapeHtml(c.developers).replace(/\n/g, '<br>')}</div>
      </div>
      <div class="credits-block">
        <div class="credits-label">// SPECIAL THANKS</div>
        <div class="credits-value">${escapeHtml(c.specialThanks)}</div>
      </div>
      <div class="credits-block">
        <div class="credits-label">// DISCLAIMER</div>
        <div class="credits-value">${escapeHtml(c.disclaimer).replace(/\n/g, '<br>')}</div>
      </div>
      <div class="credits-footer">
        ${c.footer.map(line => `<p>${escapeHtml(line)}</p>`).join('')}
      </div>
    </div>`;
}

/* ---------- LINUS APP ---------- */
let matrixRaf = null;

function renderLinusApp(body) {
  body.innerHTML = `
    <div class="linus-gate">
      <canvas id="matrix-canvas"></canvas>
      <div class="gate-inner">
        <h2>// ACCESS TERMINAL //</h2>
        <p>identity check required</p>
        <button id="gate-btn" class="gate-btn" type="button">[ AUTHENTICATE ]</button>
      </div>
    </div>`;
  startMatrix(document.getElementById("matrix-canvas"));
  document.getElementById("gate-btn").addEventListener("click", () => {
    AudioSys.success();
    stopMatrix();
    renderLinusDashboard(body);
  });
}

function stopMatrix() {
  if (matrixRaf) { cancelAnimationFrame(matrixRaf); matrixRaf = null; }
}

function startMatrix(canvas) {
  stopMatrix();
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  let w = 0, h = 0, cols = 0, drops = [];
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$+-*/=%\"'#@&_()[]{}<>";
  const fontSize = 14;

  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.floor(w / fontSize);
    drops = new Array(cols).fill(0).map(() => Math.random() * -50);
  }
  resize();
  window.addEventListener("resize", resize);

  function draw() {
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#22ff88";
    ctx.font = `${fontSize}px monospace`;
    for (let i = 0; i < cols; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)];
      ctx.fillText(ch, i * fontSize, drops[i] * fontSize);
      if (drops[i] * fontSize > h && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    }
    matrixRaf = requestAnimationFrame(draw);
  }
  draw();
}

function renderLinusDashboard(body) {
  const rank = getRank();
  body.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <span class="brand">HackMyLinus</span>
        <span id="level-badge" class="badge">Lv.${STATE.level}</span>
        <span id="rank-badge" class="badge rank" style="color:${rank.color};border-color:${rank.color}">${rank.name}</span>
      </div>
      <div class="topbar-right">
        <span id="points-badge" class="badge pts">◈ ${STATE.points}</span>
      </div>
    </header>
    <section class="stat-block">
      <div class="stat-row">
        <div class="stat-label">ENERGY <span id="energy-text" class="stat-sub"></span></div>
        <div id="energy-bar" class="bar energy" role="progressbar" aria-label="Energy"></div>
      </div>
      <div class="stat-row">
        <div class="stat-label">HEAT <span id="heat-text" class="stat-sub"></span></div>
        <div id="heat-bar" class="bar heat" role="progressbar" aria-label="Heat"></div>
      </div>
      <div class="stat-row">
        <div class="stat-label">XP <span id="xp-text" class="stat-sub"></span></div>
        <div id="xp-bar" class="bar xp" role="progressbar" aria-label="XP"></div>
      </div>
    </section>
    <main id="tab-content" class="content"></main>
    <nav class="bottom-nav" role="tablist">
      <button class="nav-btn active" data-tab="missions" type="button">MISSIONS</button>
      <button class="nav-btn" data-tab="story" type="button">STORY</button>
      <button class="nav-btn" data-tab="commands" type="button">COMMANDS</button>
      <button class="nav-btn" data-tab="rewards" type="button">REWARDS<span class="nav-badge hidden" id="rewards-badge"></span></button>
    </nav>`;

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => { AudioSys.click(); showTab(btn.dataset.tab); });
  });

  showTab("missions");
  updateHud();
}

/* ---------- TABS ---------- */
let currentTab = "missions";

function showTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  renderTab();
  updateHud();
}

function renderTab() {
  const el = document.getElementById("tab-content");
  if (!el) return;
  el.innerHTML = "";
  if (currentTab === "missions") renderMissions(el);
  else if (currentTab === "story") renderStory(el);
  else if (currentTab === "commands") renderCommands(el);
  else if (currentTab === "rewards") renderRewards(el);
}

function updateHud() {
  const levelBadge = document.getElementById("level-badge");
  const pointsBadge = document.getElementById("points-badge");
  if (!levelBadge || !pointsBadge) return;
  levelBadge.textContent = `Lv.${STATE.level}`;
  const rankEl = document.getElementById("rank-badge");
  if (rankEl) {
    const r = getRank();
    rankEl.textContent = r.name;
    rankEl.style.color = r.color;
    rankEl.style.borderColor = r.color;
  }
  if (!isAnimatingPoints) pointsBadge.textContent = `◈ ${STATE.points}`;

  const energyBar = document.getElementById("energy-bar");
  if (energyBar) {
    energyBar.innerHTML = "";
    const max = GAME_DATA.energy.max;
    const pct = STATE.energy / max;
    const filled = Math.round(pct * SEGMENTS);
    for (let i = 0; i < SEGMENTS; i++) {
      const s = document.createElement("div");
      s.className = "seg" + (i < filled ? " filled" : "");
      energyBar.appendChild(s);
    }
    energyBar.classList.toggle("low", pct < 0.25);
  }

  const eText = document.getElementById("energy-text");
  if (eText) {
    if (STATE.energy >= GAME_DATA.energy.max) eText.textContent = "FULL";
    else if (STATE.energy <= 0) eText.textContent = "DRAINED";
    else {
      const t = energyTimeToFullMs();
      const h = Math.floor(t / 3600000);
      const m = Math.floor((t % 3600000) / 60000);
      eText.textContent = h > 0 ? `refills in ${h}h ${m}m` : `refills in ${m}m`;
    }
  }

  const heatBar = document.getElementById("heat-bar");
  if (heatBar) {
    heatBar.innerHTML = "";
    const heatFilled = Math.round((STATE.heat / 100) * SEGMENTS);
    for (let i = 0; i < SEGMENTS; i++) {
      const s = document.createElement("div");
      s.className = "seg" + (i < heatFilled ? " filled" : "");
      heatBar.appendChild(s);
    }
    heatBar.classList.toggle("high", STATE.heat >= 75);
  }

  const hText = document.getElementById("heat-text");
  if (hText) {
    if (STATE.heat >= 100) hText.textContent = "BUSTED";
    else if (STATE.heat >= 75) hText.textContent = "HIGH — lay low";
    else if (STATE.heat > 0) {
      const t = heatTimeToZeroMs();
      const h = Math.floor(t / 3600000);
      const m = Math.floor((t % 3600000) / 60000);
      hText.textContent = h > 0 ? `cools in ${h}h ${m}m` : `cools in ${m}m`;
    } else {
      hText.textContent = "COLD";
    }
  }

  const xpBar = document.getElementById("xp-bar");
  if (xpBar) {
    xpBar.innerHTML = "";
    const xpNeeded = xpForNext();
    const pct = xpNeeded === Infinity ? 1 : STATE.xp / xpNeeded;
    const filled = Math.round(pct * SEGMENTS);
    for (let i = 0; i < SEGMENTS; i++) {
      const s = document.createElement("div");
      s.className = "seg" + (i < filled ? " filled" : "");
      xpBar.appendChild(s);
    }
  }

  const xpText = document.getElementById("xp-text");
  if (xpText) {
    if (STATE.level >= GAME_DATA.maxLevel) xpText.textContent = "MAX";
    else xpText.textContent = `${STATE.xp} / ${xpForNext()}`;
  }

  if (!isAnimatingPoints) updateDesktopHud();
  checkAchievements();
  updateRewardsBadge();
}

/* ---------- MISSION RENDERER ---------- */
function renderMissions(el) {
  const total = GAME_DATA.missions.length;
  const done = STATE.completedMissions.length;
  const intro = document.createElement("div");
  intro.className = "card";
  intro.innerHTML = `
    <div class="card-title">// MISSION BOARD</div>
    <div class="card-sub">${done} / ${total} complete · jobs unlock in order.</div>`;
  el.appendChild(intro);

  GAME_DATA.missions.forEach((m, idx) => {
    const isDone = STATE.completedMissions.includes(m.id);
    const levelOK = STATE.level >= m.levelReq;
    const prev = idx > 0 ? GAME_DATA.missions[idx - 1] : null;
    const prevDone = !prev || STATE.completedMissions.includes(prev.id);
    const locked = !isDone && (!levelOK || !prevDone);

    const card = document.createElement("div");
    card.className = "card" + (locked ? " locked" : "") + (isDone ? " done" : "");
    if (!locked) card.dataset.clickable = "1";

    let lockTag = "";
    let subText = m.brief;
    if (locked) {
      if (!prevDone) {
        lockTag = '<span class="tag red">LOCKED</span>';
        subText = `Finish "${prev.title}" first.`;
      } else if (!levelOK) {
        lockTag = `<span class="tag red">Lv.${m.levelReq}</span>`;
        subText = `Reach level ${m.levelReq} to unlock.`;
      }
    }

    const heatPreview = realHeatGain(m.difficulty);
    const timeStr = formatTime(m.timeLimit || 90);

    card.innerHTML = `
      <div class="card-title">
        <span>${escapeHtml(m.title)}</span>
        ${isDone ? '<span class="tag dim">DONE</span>' : ''}
        ${lockTag}
      </div>
      <div class="card-sub">${escapeHtml(subText)}</div>
      <div class="card-meta">
        <span class="tag gold">◈ ${m.rewardPoints}</span>
        <span class="tag">+${realXpGain(m.rewardXp)} XP</span>
        <span class="tag">⚡ ~${estimatedEnergy(m)}</span>
        <span class="tag red">🔥 +${heatPreview}</span>
        <span class="tag">⏱ ${timeStr}</span>
        <span class="tag dim">DIFF ${m.difficulty}</span>
      </div>`;
    if (!locked) card.addEventListener("click", () => { AudioSys.click(); openScenario(m, false); });
    el.appendChild(card);
  });
}

/* ---------- STORY RENDERER ---------- */
function renderStory(el) {
  const intro = document.createElement("div");
  intro.className = "card";
  intro.innerHTML = `
    <div class="card-title">// STORY</div>
    <div class="card-sub">Playable chapters. Each one unlocks the next.</div>`;
  el.appendChild(intro);

  GAME_DATA.stories.forEach(s => {
    const done = STATE.completedStories.includes(s.id);
    const prevDone = !s.requiresStory || STATE.completedStories.includes(s.requiresStory);
    const levelOK = STATE.level >= s.unlockLevel;
    const locked = !done && (!prevDone || !levelOK);

    const card = document.createElement("div");
    card.className = "card" + (locked ? " locked" : "") + (done ? " done" : "");
    if (!locked) card.dataset.clickable = "1";

    let status, msg;
    if (done) { status = '<span class="tag dim">COMPLETED</span>'; msg = "Tap to re-read."; }
    else if (!prevDone) { status = `<span class="tag red">LOCKED</span>`; msg = "Finish the previous chapter first."; }
    else if (!levelOK) { status = `<span class="tag red">Lv.${s.unlockLevel}</span>`; msg = `Reach level ${s.unlockLevel} to unlock.`; }
    else { status = '<span class="tag gold">NEW</span>'; msg = "Tap to read and begin."; }

    const timeStr = formatTime(s.timeLimit || 90);

    card.innerHTML = `
      <div class="card-title">
        <span>${escapeHtml(s.title)}</span>
        ${status}
      </div>
      <div class="card-sub">${escapeHtml(msg)}</div>
      <div class="card-meta">
        <span class="tag gold">◈ ${s.rewardPoints}</span>
        <span class="tag">+${realXpGain(s.rewardXp)} XP</span>
        <span class="tag">⚡ ~${estimatedEnergy(s)}</span>
        <span class="tag">⏱ ${timeStr}</span>
      </div>`;

    if (!locked) {
      card.addEventListener("click", () => {
        AudioSys.click();
        if (done) openStoryReview(s);
        else openScenario(s, true);
      });
    }
    el.appendChild(card);
  });
}

function openStoryReview(s) {
  const modal = document.getElementById("mission-modal");
  const body = document.getElementById("mission-body");
  modal.classList.remove("hidden");
  body.innerHTML = `
    <h2>${escapeHtml(s.title)}</h2>
    <p style="white-space:pre-wrap;margin:.75rem 0;color:var(--text);font-size:.85rem;line-height:1.6">${escapeHtml(s.body)}</p>
    <button id="story-close" class="btn primary" type="button">CLOSE</button>`;
  document.getElementById("story-close").addEventListener("click", () => modal.classList.add("hidden"));
}

/* ---------- COMMANDS TAB (all unlocked) ---------- */
function renderCommands(el) {
  const intro = document.createElement("div");
  intro.className = "card";
  intro.innerHTML = `
    <div class="card-title">// COMMAND LIST</div>
    <div class="card-sub">All commands are unlocked from the start. STORY commands only work inside chapters.</div>`;
  el.appendChild(intro);

  GAME_DATA.commands.forEach(c => {
    const usage = c.takesArg ? ` <${c.argName}>` : "";
    const card = document.createElement("div");
    card.className = "card";

    let status;
    if (c.storyOnly) {
      status = '<span class="tag" style="color:var(--yellow);border-color:rgba(255,204,68,.35)">STORY</span>';
    } else {
      status = '<span class="tag">READY</span>';
    }

    card.innerHTML = `
      <div class="card-title">
        <span>${escapeHtml(c.id)}${escapeHtml(usage)}</span>
        ${status}
      </div>
      <div class="card-sub">${escapeHtml(c.desc)}</div>
      <div class="card-meta"><span class="tag">⚡ ${realEnergyCost(c)} per run</span></div>`;
    el.appendChild(card);
  });
}

/* ---------- REWARDS TAB ---------- */
function renderRewards(el) {
  const refillCost = GAME_DATA.refillCost;
  const energyFull = STATE.energy >= GAME_DATA.energy.max;
  const canAfford = STATE.points >= refillCost;

  const refill = document.createElement("div");
  refill.className = "card" + (energyFull ? " done" : "");
  refill.innerHTML = `
    <div class="card-title">
      <span>⚡ ENERGY REFILL</span>
      ${energyFull ? '<span class="tag dim">FULL</span>' : '<span class="tag gold">INSTANT</span>'}
    </div>
    <div class="card-sub">${energyFull ? "Your energy is full." : "Skip the wait. Refill instantly."}</div>
    ${!energyFull ? `
      <div class="card-meta">
        <span class="tag gold">◈ ${refillCost}</span>
        <span class="tag dim">vs. ~2h wait</span>
      </div>
      <button class="btn primary" type="button" ${canAfford ? '' : 'disabled'} style="margin-top:.5rem;align-self:flex-start">
        ${canAfford ? 'REFILL NOW' : 'NOT ENOUGH ◈'}
      </button>` : ''}`;
  if (!energyFull && canAfford) {
    refill.querySelector("button").addEventListener("click", () => {
      if (!spendPoints(refillCost)) return;
      STATE.energy = GAME_DATA.energy.max;
      STATE.lastEnergyAt = Date.now();
      saveState();
      AudioSys.success();
      toast(`Energy refilled — -${refillCost} ◈`);
      updateHud();
      renderTab();
    });
  }
  el.appendChild(refill);

  const today = new Date().toISOString().slice(0, 10);
  const dcDone = STATE.dailyChallengeDate === today;
  const dc = getDailyChallenge();
  const dcCard = document.createElement("div");
  dcCard.className = "card" + (dcDone ? " done" : " highlight-card");
  dcCard.innerHTML = `
    <div class="card-title">
      <span>📅 DAILY CHALLENGE</span>
      ${dcDone ? '<span class="tag dim">COMPLETED TODAY</span>' : '<span class="tag gold">TODAY ONLY</span>'}
    </div>
    <div class="card-sub">${escapeHtml(dc.title)}</div>
    <div class="card-meta">
      <span class="tag gold">◈ ${dc.rewardPoints}</span>
      <span class="tag">+${realXpGain(dc.rewardXp)} XP</span>
      <span class="tag">⚡ ~${estimatedEnergy(dc)}</span>
      <span class="tag">⏱ ${formatTime(dc.timeLimit)}</span>
      <span class="tag red">DIFF ${dc.difficulty}</span>
    </div>
    ${dcDone ? "" : `<button class="btn primary" type="button" style="margin-top:.5rem;align-self:flex-start">TAKE THE JOB</button>`}`;
  if (!dcDone) {
    dcCard.querySelector("button").addEventListener("click", () => {
      AudioSys.click();
      openScenario(dc, false);
    });
  }
  el.appendChild(dcCard);

  const daily = document.createElement("div");
  daily.className = "card done";
  daily.innerHTML = `
    <div class="card-title"><span>DAILY LOGIN</span></div>
    <div class="card-sub">+${GAME_DATA.dailyPoints} ◈ for opening the game today.</div>
    ${STATE.pendingDaily > 0
      ? `<button class="btn primary" id="claim-daily" type="button">CLAIM +${STATE.pendingDaily} ◈</button>`
      : `<div class="card-meta"><span class="tag dim">CLAIMED</span></div>`}`;
  el.appendChild(daily);
  const cb = daily.querySelector("#claim-daily");
  if (cb) cb.addEventListener("click", () => {
    const n = claimDaily();
    if (n > 0) {
      awardPoints(n);
      toast(`+${n} ◈ claimed`);
      renderTab();
    }
  });

  const qHead = document.createElement("div");
  qHead.className = "card";
  qHead.innerHTML = `
    <div class="card-title">// QUESTS</div>
    <div class="card-sub">Complete them to earn points.</div>`;
  el.appendChild(qHead);

  GAME_DATA.quests.forEach(q => {
    const claimed = STATE.claimedQuests.includes(q.id);
    const claimable = questClaimable(q);
    const prog = questProgress(q);
    const card = document.createElement("div");
    card.className = "card" + (claimed ? " done" : "");
    card.innerHTML = `
      <div class="card-title">
        <span>${escapeHtml(q.title)}</span>
        ${claimed ? '<span class="tag dim">CLAIMED</span>'
                  : (claimable ? '<span class="tag gold">READY</span>'
                               : `<span class="tag dim">${prog}/${q.target}</span>`)}
      </div>
      <div class="card-sub">${escapeHtml(q.desc)}</div>
      <div class="card-meta"><span class="tag gold">◈ ${q.rewardPoints}</span></div>
      ${claimable ? `<button class="btn primary" type="button">CLAIM</button>` : ""}`;
    if (claimable) {
      card.querySelector("button").addEventListener("click", (e) => {
        e.stopPropagation();
        const n = claimQuest(q);
        if (n > 0) {
          awardPoints(n);
          toast(`+${n} ◈ claimed`);
          renderTab();
        }
      });
    }
    el.appendChild(card);
  });

  const aHead = document.createElement("div");
  aHead.className = "card";
  const unlockedCount = (STATE.achievements || []).length;
  aHead.innerHTML = `
    <div class="card-title">// ACHIEVEMENTS</div>
    <div class="card-sub">${unlockedCount} / ${GAME_DATA.achievements.length} unlocked</div>`;
  el.appendChild(aHead);

  GAME_DATA.achievements.forEach(a => {
    const unlocked = (STATE.achievements || []).includes(a.id);
    const card = document.createElement("div");
    card.className = "card" + (unlocked ? " done" : " locked");
    card.innerHTML = `
      <div class="card-title">
        <span>${unlocked ? "🏆" : "🔒"} ${escapeHtml(a.title)}</span>
        ${unlocked ? '<span class="tag gold">UNLOCKED</span>' : '<span class="tag dim">LOCKED</span>'}
      </div>
      <div class="card-sub">${escapeHtml(a.desc)}</div>`;
    el.appendChild(card);
  });

  const sHead = document.createElement("div");
  sHead.className = "card";
  sHead.innerHTML = `
    <div class="card-title">// SHARE</div>
    <div class="card-sub">Generate a hack report you can download and share.</div>
    <button class="btn primary" id="btn-share" type="button" style="margin-top:.5rem;align-self:flex-start">GENERATE SHARE CARD</button>`;
  el.appendChild(sHead);
  document.getElementById("btn-share").addEventListener("click", () => openShareCard());
}

/* ---------- SCENARIO FLOW ---------- */
let currentMission = null;
let currentTerminal = null;
let cmdHistory = [];
let historyIndex = -1;
let missionEnding = false;


/* ---------- TIMER ---------- */
let missionTimer = null;
let missionTimeLeft = 0;
let missionTimeTotal = 0;
let missionDeadline = 0;

function createMissionTimerBox() {
  const host = document.getElementById("mission-body");
  if (!host) {
    console.error("HackMyLife: mission-body element not found.");
    return null;
  }

  let el = document.getElementById("mission-timer");

  if (!el) {
    el = document.createElement("div");
    el.id = "mission-timer";
    el.className = "mission-timer";

    el.innerHTML = `
      <div class="timer-bar">
        <div class="timer-fill"></div>
      </div>
      <span class="timer-text">0:00</span>
    `;
  }

  if (el.parentElement !== host) {
    host.prepend(el);
  }

  // Make sure the timer is not hidden.
  el.style.display = "flex";
  el.style.visibility = "visible";
  el.style.opacity = "1";
  el.style.width = "100%";
  el.style.position = "relative";
  el.style.zIndex = "5";

  return el;
}

function removeMissionTimerBox() {
  const el = document.getElementById("mission-timer");
  if (el) el.remove();
}

function startMissionTimer(seconds) {
  stopMissionTimer();

  missionTimeTotal = Math.max(1, Number(seconds) || 60);
  missionTimeLeft = missionTimeTotal;
  missionDeadline = Date.now() + missionTimeTotal * 1000;

  createMissionTimerBox();
  updateTimerDisplay();

  missionTimer = setInterval(timerTick, 100);
}

function stopMissionTimer() {
  if (missionTimer) {
    clearInterval(missionTimer);
    missionTimer = null;
  }

  missionDeadline = 0;
}

function timerTick() {
  if (!missionDeadline || missionEnding) return;

  missionTimeLeft = Math.max(0, (missionDeadline - Date.now()) / 1000);

  updateTimerDisplay();

  if (missionTimeLeft <= 0) {
    stopMissionTimer();
    failScenario("timeout");
  }
}

function updateTimerDisplay() {
  const el = createMissionTimerBox();
  if (!el) return;

  const sec = Math.ceil(missionTimeLeft);
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;

  const textEl = el.querySelector(".timer-text");
  const fillEl = el.querySelector(".timer-fill");

  if (textEl) {
    textEl.textContent =
      `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  if (fillEl) {
    fillEl.style.width =
      `${Math.max(0, (missionTimeLeft / missionTimeTotal) * 100)}%`;
  }

  if (sec <= 10) {
    el.classList.add("critical");
    el.classList.remove("low");
  } else if (sec <= 30) {
    el.classList.add("low");
    el.classList.remove("critical");
  } else {
    el.classList.remove("low", "critical");
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && missionDeadline && !missionEnding) {
    timerTick();
  }
});

window.addEventListener("focus", () => {
  if (missionDeadline && !missionEnding) {
    timerTick();
  }
});
/* ---------- SCENARIO FLOW (continued) ---------- */
function openScenario(s, isStory) {
  currentMission = { ...s, isStory: !!isStory };
  document.getElementById("mission-modal").classList.remove("hidden");
  renderBrief();
}

function renderBrief() {
  const m = currentMission;
  const body = document.getElementById("mission-body");
  const used = STATE.helpUses[m.id] || 0;
  const canFree = used < GAME_DATA.helpFreeUses;
  const helpLabel = canFree
    ? `HINT (${GAME_DATA.helpFreeUses - used} free)`
    : `HINT (${GAME_DATA.helpCost} ◈)`;

  const stepsHtml = m.walkthrough
    .map(s => `<li style="margin-bottom:.4rem">${escapeHtml(substIP(s))}</li>`)
    .join("");

  const narrativeHtml = m.isStory
    ? `<div style="white-space:pre-wrap;color:var(--text);font-size:.82rem;line-height:1.6;margin:.75rem 0;padding:.75rem;border-left:2px solid var(--green-dim);background:rgba(34,255,136,.03)">${escapeHtml(m.body)}</div>`
    : "";

  const heatPreview = realHeatGain(m.difficulty);
  const timeStr = formatTime(m.timeLimit || 90);

  body.innerHTML = `
    <h2>${escapeHtml(m.title)}</h2>
    ${narrativeHtml}
    <div class="card-meta" style="margin-bottom:.75rem">
      ${m.isStory
        ? '<span class="tag">CHAPTER</span>'
        : (m.isDaily ? '<span class="tag gold">DAILY</span>' : `<span class="tag">CLIENT: ${escapeHtml(m.client)}</span>`)}
      <span class="tag gold">◈ ${m.rewardPoints}</span>
      <span class="tag">+${realXpGain(m.rewardXp)} XP</span>
      <span class="tag">⚡ ~${estimatedEnergy(m)}</span>
      <span class="tag red">🔥 +${heatPreview}</span>
      <span class="tag">⏱ ${timeStr}</span>
    </div>
    <p>${escapeHtml(m.brief)}</p>
    <p style="margin-top:.5rem;color:var(--green-dim)">
      <strong>TARGET:</strong> ${escapeHtml(m.targetHint)}
    </p>
    <div style="margin-top:.85rem;padding:.75rem;border:1px solid var(--green-dim);border-radius:4px;background:rgba(34,255,136,.04)">
      <div style="color:var(--green);font-size:.75rem;letter-spacing:.1em;margin-bottom:.5rem">// STEPS</div>
      <ol style="padding-left:1.2rem;color:var(--text);font-size:.8rem;line-height:1.5">${stepsHtml}</ol>
    </div>
    <div style="margin-top:.75rem;font-size:.75rem;color:var(--yellow)">
      ⏱ You have ${timeStr} once you launch. Timer keeps running even if you leave the app.
    </div>
    <div id="help-box" class="card-sub" style="margin-top:.75rem"></div>
    <div style="display:flex;gap:.5rem;margin-top:1rem;flex-wrap:wrap">
      <button id="btn-launch" class="btn primary" type="button">${m.isStory ? "BEGIN CHAPTER" : "LAUNCH MISSION"}</button>
      <button id="btn-help" class="btn ghost" type="button">${helpLabel}</button>
    </div>`;

  document.getElementById("btn-launch").addEventListener("click", launchScenario);
  document.getElementById("btn-help").addEventListener("click", () => {
    const count = STATE.helpUses[m.id] || 0;
    if (count < GAME_DATA.helpFreeUses) {
      STATE.helpUses[m.id] = count + 1;
      saveState();
      showHelpText();
      renderBrief();
    } else if (spendPoints(GAME_DATA.helpCost)) {
      STATE.helpUses[m.id] = count + 1;
      saveState();
      showHelpText();
      updateHud();
      renderBrief();
    } else {
      AudioSys.fail();
      toast("Not enough points");
    }
  });
}

function showHelpText() {
  const box = document.getElementById("help-box");
  if (!box) return;
  box.innerHTML = `<span style="color:var(--green)">// HINT:</span> ${escapeHtml(substIP(currentMission.help))}`;
}

function launchScenario() {
  currentTerminal = {
    discovered: false,
    scanned: false,
    activeSession: null,
    completedSteps: new Set(),
  };
  cmdHistory = [];
  historyIndex = -1;
  missionEnding = false;
  renderTerminal();
  startMissionTimer(currentMission.timeLimit || 90);
}


function renderTerminal() {
  const m = currentMission;
  const body = document.getElementById("mission-body");
  const timeStr = formatTime(m.timeLimit || 90);

  body.innerHTML = `
    <div id="mission-timer" class="mission-timer">
      <div class="timer-bar">
        <div class="timer-fill"></div>
      </div>
      <span class="timer-text">0:00</span>
    </div>

    <h2>${escapeHtml(m.title)} — LIVE</h2>
    <div class="card-sub" style="margin-bottom:.5rem">
      type <code style="color:var(--green)">help</code> for commands · <code style="color:var(--green)">hint</code> for next step
    </div>
    <div id="term" class="terminal"></div>
    <form id="cmd-form" class="cmd-form" autocomplete="off">
      <span class="prompt">&gt;</span>
      <input id="cmd-input" class="cmd-input" type="text" inputmode="text"
        autocapitalize="off" autocorrect="off" spellcheck="false"
        placeholder="enter command..." />
      <button type="submit" class="btn primary cmd-run">RUN</button>
    </form>
    <div style="display:flex;gap:.5rem;margin-top:.25rem;flex-wrap:wrap">
      <button id="btn-abort" class="btn ghost" type="button">ABORT</button>
      <button id="btn-hint" class="btn ghost" type="button">HINT</button>
    </div>`;
}

  const term = document.getElementById("term");
  const input = document.getElementById("cmd-input");
  const form = document.getElementById("cmd-form");

  term.addEventListener("click", () => input.focus());
  termLog(term, `> session established`, "dim");
  termLog(term, `> target: ${m.targetHint}`, "dim");
  termLog(term, `> time limit: ${timeStr}`, "dim");
  termLog(term, `> type \`hint\` if you're stuck`, "dim");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    input.value = "";
    cmdHistory.push(val);
    historyIndex = cmdHistory.length;
    executeCommand(val, term);
    input.focus();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (historyIndex > 0) { historyIndex--; input.value = cmdHistory[historyIndex]; }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex < cmdHistory.length - 1) {
        historyIndex++; input.value = cmdHistory[historyIndex];
      } else { historyIndex = cmdHistory.length; input.value = ""; }
    }
  });

  document.getElementById("btn-abort").addEventListener("click", closeMission);
  document.getElementById("btn-hint").addEventListener("click", () => {
    executeCommand("hint", term);
    input.focus();
  });
  try { input.focus({ preventScroll: true }); } catch {}
}

function showNextHint(term) {
  const m = currentMission;
  const steps = m.requiredSteps;
  const nextStep = steps.find(s => !currentTerminal.completedSteps.has(s));
  if (!nextStep) { termLog(term, "  mission almost done — check your objective.", "dim"); return; }
  const idx = steps.indexOf(nextStep);
  const hintText = m.walkthrough[idx] || m.help;
  termLog(term, `  next step: ${substIP(hintText)}`, "ok");
}

function printEgg(key, term) {
  const egg = GAME_DATA.easterEggs[key];
  const out = typeof egg === "function" ? egg() : egg;
  if (out) {
    String(out).split("\n").forEach(line => termLog(term, "  " + line, "dim"));
  }
}

function executeCommand(raw, term) {
  termLog(term, `> ${raw}`);
  const parts = raw.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = parts.slice(1).join(" ");
  const rawLower = raw.trim().toLowerCase();

  if (GAME_DATA.easterEggs && rawLower in GAME_DATA.easterEggs) { printEgg(rawLower, term); return; }
  if (GAME_DATA.easterEggs && cmd in GAME_DATA.easterEggs) { printEgg(cmd, term); return; }

  if (cmd === "help") { doHelp(term); return; }
  if (cmd === "hint") { handleHint(term); return; }
  if (cmd === "clear") { term.innerHTML = ""; return; }
  if (cmd === "ls") { doLs(term); return; }
  if (cmd === "whoami") { termLog(term, "  unknown. that's the point.", "dim"); return; }

  const cmdDef = GAME_DATA.commands.find(c => c.id === cmd);
  if (!cmdDef) { AudioSys.fail(); termLog(term, `  unknown command: ${cmd}`, "err"); return; }

  if (cmdDef.storyOnly && !currentMission?.isStory) {
    AudioSys.fail();
    termLog(term, `  ${cmd} is only available in story chapters`, "err");
    return;
  }

  if (cmdDef.takesArg && !arg) {
    AudioSys.fail();
    termLog(term, `  usage: ${cmd} <${cmdDef.argName}>`, "err"); return;
  }

  switch (cmd) {
    case "search":  doSearch(arg, term, cmdDef); break;
    case "scan":    doScan(arg, term, cmdDef); break;
    case "connect": doConnect(arg, term, cmdDef); break;
    case "crack":   doSessionAction("crack",   term, cmdDef, "password hash cracked"); break;
    case "exploit": doSessionAction("exploit", term, cmdDef, "vulnerability triggered"); break;
    case "inject":  doSessionAction("inject",  term, cmdDef, "payload injected"); break;
    case "zero":    doSessionAction("zero",    term, cmdDef, "zero-day deployed"); break;
    case "read":    doSessionAction("read",    term, cmdDef, "file read"); break;
    case "decrypt": doSessionAction("decrypt", term, cmdDef, "file decrypted"); break;
    case "accept":  doSessionAction("accept",  term, cmdDef, "offer accepted"); break;
    case "spoof":   doNoTargetAction("spoof",  term, cmdDef, "origin masked"); break;
    case "proxy":   doNoTargetAction("proxy",  term, cmdDef, "relay chain active"); break;
    case "wipe":    doNoTargetAction("wipe",   term, cmdDef, "forensic traces erased"); break;
    case "exit":    doExit(term, cmdDef); break;
  }
}

function handleHint(term) {
  const m = currentMission;
  const used = STATE.helpUses[m.id] || 0;
  if (used < GAME_DATA.helpFreeUses) {
    STATE.helpUses[m.id] = used + 1;
    saveState();
    termLog(term, `  // hint (${GAME_DATA.helpFreeUses - used - 1} free remaining)`, "dim");
    showNextHint(term);
    AudioSys.success();
  } else if (spendPoints(GAME_DATA.helpCost)) {
    STATE.helpUses[m.id] = used + 1;
    saveState();
    updateHud();
    termLog(term, `  // hint (-${GAME_DATA.helpCost} ◈)`, "dim");
    showNextHint(term);
    AudioSys.coins(GAME_DATA.helpCost);
  } else {
    AudioSys.fail();
    termLog(term, `  not enough points (need ◈${GAME_DATA.helpCost})`, "err");
  }
}

function chargeEnergy(cmdDef) {
  const cost = realEnergyCost(cmdDef);
  if (STATE.energy < cost) return false;
  STATE.energy -= cost;
  saveState();
  updateHud();
  emitEvent("command_run");
  return true;
}

function doSearch(arg, term, cmdDef) {
  const q = arg.toLowerCase();
  const match = currentMission.searchTerms.some(t => q.includes(t));
  if (!match) { AudioSys.fail(); termLog(term, `  no results for "${arg}"`, "err"); return; }
  if (!chargeEnergy(cmdDef)) { AudioSys.fail(); termLog(term, "  not enough energy", "err"); return; }
  AudioSys.success();
  currentTerminal.discovered = true;
  termLog(term, `  ${currentMission.ip} — ${currentMission.ipDescription}`, "ok");
  markStep("search");
}

function doScan(ipArg, term, cmdDef) {
  if (!currentTerminal.discovered) {
    AudioSys.fail(); termLog(term, "  no target known — try `search <keyword>` first", "err"); return;
  }
  const ip = cleanArg(ipArg);
  if (!ip || /^ip$/i.test(ip)) {
    AudioSys.fail(); termLog(term, `  that's the placeholder — use the real IP: scan ${currentMission.ip}`, "err"); return;
  }
  if (ip !== currentMission.ip) {
    AudioSys.fail(); termLog(term, `  no host at ${ip}`, "err"); return;
  }
  if (!chargeEnergy(cmdDef)) { AudioSys.fail(); termLog(term, "  not enough energy", "err"); return; }
  AudioSys.success();
  termLog(term, "  22/tcp   open  ssh", "dim");
  termLog(term, "  80/tcp   open  http", "dim");
  termLog(term, "  443/tcp  open  https", "dim");
  currentTerminal.scanned = true;
  markStep("scan");
}

function doConnect(ipArg, term, cmdDef) {
  if (!currentTerminal.scanned) {
    AudioSys.fail(); termLog(term, "  target not scanned — try `scan <ip>` first", "err"); return;
  }
  const ip = cleanArg(ipArg);
  if (!ip || /^ip$/i.test(ip)) {
    AudioSys.fail(); termLog(term, `  that's the placeholder — use the real IP: connect ${currentMission.ip}`, "err"); return;
  }
  if (ip !== currentMission.ip) {
    AudioSys.fail(); termLog(term, `  no host at ${ip}`, "err"); return;
  }
  if (!chargeEnergy(cmdDef)) { AudioSys.fail(); termLog(term, "  not enough energy", "err"); return; }
  AudioSys.success();
  currentTerminal.activeSession = ip;
  termLog(term, `  session opened on ${ip}`, "ok");
  markStep("connect");
}

function doSessionAction(cmd, term, cmdDef, successMsg) {
  if (!currentTerminal.activeSession) {
    AudioSys.fail(); termLog(term, "  no active session — connect first", "err"); return;
  }
  if (!chargeEnergy(cmdDef)) { AudioSys.fail(); termLog(term, "  not enough energy", "err"); return; }
  AudioSys.success();
  termLog(term, `  ${successMsg}`, "ok");
  markStep(cmd);
}

function doNoTargetAction(cmd, term, cmdDef, successMsg) {
  if (!chargeEnergy(cmdDef)) { AudioSys.fail(); termLog(term, "  not enough energy", "err"); return; }
  AudioSys.success();
  termLog(term, `  ${successMsg}`, "ok");
  markStep(cmd);
}

function doExit(term, cmdDef) {
  if (!currentTerminal.activeSession) { AudioSys.fail(); termLog(term, "  no active session", "err"); return; }
  chargeEnergy(cmdDef);
  currentTerminal.activeSession = null;
  termLog(term, `  session closed`, "ok");
  markStep("exit");
}

function doHelp(term) {
  termLog(term, "  available commands:", "dim");
  GAME_DATA.commands.forEach(c => {
    if (c.storyOnly && !currentMission?.isStory) return;
    const usage = c.takesArg ? ` <${c.argName}>` : "";
    termLog(term, `    ${c.id}${usage} — ${c.desc}`, "");
  });
  termLog(term, "    hint / ls / clear / whoami — built-in", "dim");
}

function doLs(term) {
  if (!currentTerminal.discovered) { termLog(term, "  no hosts known — try `search <keyword>`", "dim"); return; }
  termLog(term, `  ${currentMission.ip} — ${currentMission.ipDescription}`, "ok");
  if (currentTerminal.activeSession) termLog(term, `  (connected to ${currentTerminal.activeSession})`, "dim");
}

function markStep(step) {
  if (!currentTerminal.completedSteps.has(step)) {
    currentTerminal.completedSteps.add(step);
    if (step === "wipe") emitEvent("command_wipe");
  }
  checkScenarioComplete();
}

function checkScenarioComplete() {
  const allDone = currentMission.requiredSteps.every(s => currentTerminal.completedSteps.has(s));
  if (allDone) setTimeout(finishScenario, 500);
}

function failScenario(reason) {
  if (missionEnding) return;
  missionEnding = true;
  stopMissionTimer();
  removeMissionTimerBox();
  const m = currentMission;
  if (!m) return;

  const heatGain = Math.round(realHeatGain(m.difficulty) * 0.5);
  STATE.heat = Math.min(100, STATE.heat + heatGain);
  STATE.lastHeatAt = Date.now();
  saveState();

  const busted = checkBusted();
  updateHud();

  const body = document.getElementById("mission-body");

  let bustedHtml = "";
  if (busted) {
    bustedHtml = `
      <div style="border:1px solid var(--red);border-radius:4px;padding:.75rem;background:rgba(255,68,85,.08);margin-bottom:.75rem">
        <div style="color:var(--red);font-size:.7rem;letter-spacing:.1em;margin-bottom:.4rem">// ALSO BUSTED</div>
        <div class="card-meta" style="flex-wrap:wrap">
          <span class="tag red">-${busted.xpLoss} XP</span>
          <span class="tag red">-${busted.ptsLoss} ◈</span>
          <span class="tag dim">heat reset to ${GAME_DATA.bustHeatReset}</span>
        </div>
      </div>`;
  }

  body.innerHTML = `
    <h2 style="text-align:center;color:var(--red);font-size:1.3rem">⚠ ACCESS DENIED ⚠</h2>
    <div style="text-align:center;font-size:3rem;margin:.75rem 0;animation:pulse-red 1s infinite">🔒</div>
    <p style="text-align:center;color:var(--red);font-size:.9rem;margin-bottom:.5rem">
      Your IP has been detected. You've been logged out of the server.
    </p>
    <p style="text-align:center;color:var(--muted);font-size:.82rem;margin-bottom:1rem">
      Mission failed. No rewards.
    </p>
    <div class="card-meta" style="justify-content:center;margin-bottom:.75rem">
      <span class="tag red">🔥 +${heatGain} HEAT</span>
      <span class="tag dim">attempt traced</span>
    </div>
    ${bustedHtml}
    <button id="btn-fail-close" class="btn primary" type="button" style="width:100%">ACCEPT</button>`;

  AudioSys.fail();
  setTimeout(() => AudioSys.fail(), 350);
  setTimeout(() => AudioSys.fail(), 700);
  document.body.classList.add("busted-shake");
  setTimeout(() => document.body.classList.remove("busted-shake"), 700);

  document.getElementById("btn-fail-close").addEventListener("click", closeMission);
  toast("Mission failed — IP detected", 3500);
}

function finishScenario() {
  if (missionEnding) return;
  missionEnding = true;
  stopMissionTimer();
  removeMissionTimerBox();

  const m = currentMission;
  const isStory = m.isStory;

  let firstTime = false;
  let pointsGained = 0;
  let xpGained = 0;

  if (isStory) {
    firstTime = !STATE.completedStories.includes(m.id);
    if (firstTime) {
      STATE.completedStories.push(m.id);
      const xpToAdd = realXpGain(m.rewardXp);
      addXp(xpToAdd);
      pointsGained = m.rewardPoints;
      xpGained = xpToAdd;
      emitEvent("story_complete");
    }
  } else if (m.isDaily) {
    firstTime = true;
    STATE.dailyChallengeDate = new Date().toISOString().slice(0, 10);
    const xpToAdd = realXpGain(m.rewardXp);
    addXp(xpToAdd);
    pointsGained = m.rewardPoints;
    xpGained = xpToAdd;
    emitEvent("mission_complete");
  } else {
    firstTime = !STATE.completedMissions.includes(m.id);
    if (firstTime) {
      STATE.completedMissions.push(m.id);
      const xpToAdd = realXpGain(m.rewardXp);
      addXp(xpToAdd);
      pointsGained = m.rewardPoints;
      xpGained = xpToAdd;
      emitEvent("mission_complete");
    } else {
      pointsGained = Math.round(m.rewardPoints * 0.3);
    }
  }

  const heatGain = realHeatGain(m.difficulty);
  STATE.heat = Math.min(100, STATE.heat + heatGain);
  STATE.lastHeatAt = Date.now();
  saveState();
  updateHud();

  awardPoints(pointsGained);
  checkAchievements();

  const busted = checkBusted();

  if (busted) {
    showBustedScreen(m, pointsGained, xpGained, heatGain, busted, isStory);
    return;
  }

  const body = document.getElementById("mission-body");
  body.innerHTML = `
    <h2 style="text-align:center">${isStory ? "CHAPTER COMPLETE" : (m.isDaily ? "DAILY COMPLETE" : "MISSION COMPLETE")}</h2>
    <div class="complete-points" id="big-points">◈ 0</div>
    <p style="text-align:center;color:var(--muted);font-size:.8rem">${escapeHtml(m.title)}</p>
    <div class="card-meta" style="justify-content:center;margin:.75rem 0">
      ${xpGained ? `<span class="tag">+${xpGained} XP</span>` : ""}
      <span class="tag red">+${heatGain} HEAT</span>
      ${firstTime && isStory ? `<span class="tag gold">NEW CHAPTER AVAILABLE</span>` : ""}
      ${!firstTime && !m.isDaily ? `<span class="tag dim">REPLAY</span>` : ""}
    </div>
    <button id="btn-close" class="btn primary" type="button" style="width:100%">CLOSE</button>`;

  const bigPoints = document.getElementById("big-points");
  if (bigPoints) animateCount(bigPoints, 0, pointsGained, 1100, "◈ ");

  document.getElementById("btn-close").addEventListener("click", closeMission);
  toast(`${isStory ? "Chapter" : (m.isDaily ? "Daily" : "Mission")} complete: +${pointsGained} ◈`);
}

function showBustedScreen(m, pointsGained, xpGained, heatGain, busted, isStory) {
  const body = document.getElementById("mission-body");
  body.innerHTML = `
    <h2 style="text-align:center;color:var(--red);font-size:1.4rem">⚠ BUSTED ⚠</h2>
    <div style="text-align:center;font-size:3rem;margin:.75rem 0;animation:pulse-red 1s infinite">🚔</div>
    <p style="text-align:center;color:var(--red);font-size:.9rem;margin-bottom:1rem">
      The cops traced you. You got sloppy.
    </p>

    <div style="border:1px solid var(--green-dim);border-radius:4px;padding:.75rem;background:rgba(34,255,136,.04);margin-bottom:.75rem">
      <div style="color:var(--green);font-size:.7rem;letter-spacing:.1em;margin-bottom:.4rem">// EARNED THIS RUN</div>
      <div class="card-meta" style="flex-wrap:wrap">
        <span class="tag gold">+${pointsGained} ◈</span>
        ${xpGained ? `<span class="tag">+${xpGained} XP</span>` : ""}
        <span class="tag red">+${heatGain} heat</span>
      </div>
    </div>

    <div style="border:1px solid var(--red);border-radius:4px;padding:.75rem;background:rgba(255,68,85,.08);margin-bottom:.75rem">
      <div style="color:var(--red);font-size:.7rem;letter-spacing:.1em;margin-bottom:.4rem">// CONSEQUENCES</div>
      <div class="card-meta" style="flex-wrap:wrap">
        <span class="tag red">-${busted.xpLoss} XP</span>
        <span class="tag red">-${busted.ptsLoss} ◈</span>
        <span class="tag dim">heat reset to ${GAME_DATA.bustHeatReset}</span>
      </div>
    </div>

    <p style="text-align:center;font-size:.75rem;color:var(--muted);margin-bottom:1rem">
      Lay low. Let the heat cool before you hack again.
    </p>
    <button id="btn-close" class="btn primary" type="button" style="width:100%">ACCEPT</button>`;

  AudioSys.fail();
  setTimeout(() => AudioSys.fail(), 350);
  setTimeout(() => AudioSys.fail(), 700);
  document.body.classList.add("busted-shake");
  setTimeout(() => document.body.classList.remove("busted-shake"), 700);

  document.getElementById("btn-close").addEventListener("click", closeMission);
  toast("BUSTED — consequences applied", 4000);
}

function closeMission() {
  stopMissionTimer();
  removeMissionTimerBox();
  missionEnding = false;
  document.getElementById("mission-modal").classList.add("hidden");
  currentMission = null;
  currentTerminal = null;
  renderTab();
  updateHud();
}

function termLog(term, text, cls = "") {
  const line = document.createElement("div");
  line.className = "line " + cls;
  line.textContent = text;
  term.appendChild(line);
  term.scrollTop = term.scrollHeight;
}

/* ---------- SHARE CARD ---------- */
function openShareCard() {
  const modal = document.getElementById("mission-modal");
  const body = document.getElementById("mission-body");
  modal.classList.remove("hidden");

  body.innerHTML = `
    <h2 style="text-align:center">HACK REPORT</h2>
    <div style="display:flex;justify-content:center;margin:.75rem 0">
      <canvas id="share-canvas" width="720" height="900" style="max-width:100%;height:auto;border:1px solid var(--green-dim);border-radius:4px"></canvas>
    </div>
    <div style="display:flex;gap:.5rem;flex-wrap:wrap;justify-content:center">
      <button id="share-download" class="btn primary" type="button">DOWNLOAD PNG</button>
      <button id="share-close" class="btn ghost" type="button">CLOSE</button>
    </div>`;

  drawShareCard(document.getElementById("share-canvas"));

  document.getElementById("share-download").addEventListener("click", () => {
    const canvas = document.getElementById("share-canvas");
    const link = document.createElement("a");
    link.download = "hackmylife-report.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    AudioSys.success();
    toast("Downloaded — share it wherever.");
  });

  document.getElementById("share-close").addEventListener("click", () => modal.classList.add("hidden"));
}

function drawShareCard(canvas) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const rank = getRank();

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#050505");
  grad.addColorStop(1, "#0a1a0e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = "rgba(34,255,136,0.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.strokeStyle = rank.color;
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  const center = W / 2;
  ctx.textAlign = "center";

  ctx.fillStyle = "#22ff88";
  ctx.font = "bold 56px monospace";
  ctx.fillText("HACKMYLIFE", center, 110);

  ctx.fillStyle = "rgba(34,255,136,0.5)";
  ctx.font = "18px monospace";
  ctx.fillText("— HACK REPORT —", center, 145);

  ctx.fillStyle = rank.color;
  ctx.font = "bold 44px monospace";
  ctx.fillText(rank.name, center, 240);

  ctx.fillStyle = "#a8ffcf";
  ctx.font = "bold 32px monospace";
  ctx.fillText(STATE.operatorName || "OPERATOR", center, 300);

  ctx.fillStyle = "rgba(168,255,207,0.6)";
  ctx.font = "18px monospace";
  ctx.fillText(`LEVEL ${STATE.level}`, center, 335);

  const statY = 420;
  const statW = 260;
  const statH = 130;
  const gap = 30;
  const stats = [
    { label: "POINTS", value: STATE.points, color: "#ffcc44" },
    { label: "MISSIONS", value: `${STATE.completedMissions.length}/16`, color: "#22ff88" },
    { label: "STORY", value: `${STATE.completedStories.length}/5`, color: "#22ff88" },
    { label: "ACHIEVEMENTS", value: `${(STATE.achievements || []).length}/${GAME_DATA.achievements.length}`, color: "#ffcc44" },
  ];

  stats.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = center - statW - gap / 2 + col * (statW + gap);
    const y = statY + row * (statH + gap);

    ctx.fillStyle = "rgba(34,255,136,0.05)";
    ctx.fillRect(x, y, statW, statH);
    ctx.strokeStyle = "rgba(34,255,136,0.3)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, statW, statH);

    ctx.fillStyle = "#4a7a5a";
    ctx.font = "16px monospace";
    ctx.fillText(s.label, x + statW / 2, y + 40);

    ctx.fillStyle = s.color;
    ctx.font = "bold 44px monospace";
    ctx.fillText(String(s.value), x + statW / 2, y + 95);
  });

  const flavor = {
    rookie: "every legend starts somewhere.",
    bronze: "getting warmer.",
    silver: "people are starting to notice.",
    gold: "the network respects you now.",
    ghost: "you were never here.",
    legend: "they tell stories about you.",
  }[rank.id] || "";

  ctx.fillStyle = "rgba(168,255,207,0.5)";
  ctx.font = "italic 18px monospace";
  ctx.fillText(`"${flavor}"`, center, H - 100);

  ctx.fillStyle = "rgba(34,255,136,0.4)";
  ctx.font = "14px monospace";
  ctx.fillText("hackmylife.game — " + new Date().toISOString().slice(0, 10), center, H - 45);
}

/* ---------- SETTINGS ---------- */
function renderSettings(body) {
  body.innerHTML = `
    <div class="settings-panel">
      <div class="setting-row">
        <div class="setting-info">
          <div class="setting-name">Operator name</div>
          <div class="setting-desc">Shown on your share card.</div>
        </div>
        <input id="inp-operator" type="text" maxlength="16"
          value="${escapeHtml(STATE.operatorName || 'OPERATOR')}"
          style="background:var(--panel-2);color:var(--green);font-family:var(--font-mono);font-size:.8rem;border:1px solid var(--green-dim);padding:.4em .6em;border-radius:3px;outline:none;max-width:140px" />
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <div class="setting-name">Background music</div>
          <div class="setting-desc">Dark cyberpunk loop.</div>
        </div>
        <button class="toggle ${STATE.settings.music ? "on" : ""}" id="tg-music" type="button" aria-label="Toggle music"></button>
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <div class="setting-name">Sound effects</div>
          <div class="setting-desc">Clicks, coins, terminal sounds.</div>
        </div>
        <button class="toggle ${STATE.settings.sfx ? "on" : ""}" id="tg-sfx" type="button" aria-label="Toggle sound effects"></button>
      </div>
      <div class="install-note">
        <strong>Install to home screen:</strong> open the browser menu → "Add to Home Screen".
        Works offline, fullscreen, feels like an app.
      </div>
      <div class="danger-zone">
        <div class="danger-title">// DANGER ZONE</div>
        <div class="danger-desc">Wipe all progress, points, missions, and settings. Cannot be undone.</div>
        <button class="btn danger" id="btn-wipe" type="button">WIPE ALL DATA</button>
      </div>
    </div>`;

  document.getElementById("inp-operator").addEventListener("change", (e) => {
    STATE.operatorName = (e.target.value || "OPERATOR").slice(0, 16);
    saveState();
    toast("Name saved");
  });

  document.getElementById("tg-music").addEventListener("click", (e) => {
    STATE.settings.music = !STATE.settings.music;
    saveState();
    e.currentTarget.classList.toggle("on", STATE.settings.music);
    AudioSys.setMusicEnabled(STATE.settings.music);
    AudioSys.click();
  });

  document.getElementById("tg-sfx").addEventListener("click", (e) => {
    STATE.settings.sfx = !STATE.settings.sfx;
    saveState();
    e.currentTarget.classList.toggle("on", STATE.settings.sfx);
    if (STATE.settings.sfx) AudioSys.click();
  });

  document.getElementById("btn-wipe").addEventListener("click", () => {
    if (confirm("Wipe ALL data? This cannot be undone.")) wipeState();
  });
}

/* ---------- UTILS ---------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

let toastTimer = null;
function toast(msg, ms = 2200) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), ms);
}

/* ---------- GLOBAL ---------- */
document.addEventListener("click", (e) => {
  if (e.target.id === "tutorial-close") {
    STATE.tutorialSeen = true;
    saveState();
    document.getElementById("tutorial-modal").classList.add("hidden");
  }
  if (e.target.id === "mission-close") closeMission();
  if (e.target.id === "win-close") closeApp();
});

startPrompt.addEventListener("click", enterGame);

document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") &&
      !startPrompt.classList.contains("hidden") &&
      !bootScreen.classList.contains("fade-out")) {
    e.preventDefault();
    enterGame();
  }
});

buildLoadingBar();
setTimeout(runBoot, 300);
