/* ============================================================
   HackMyLife — Audio system v2
   Louder SFX + coin ticks + dark cyberpunk music
   ============================================================ */

const AudioSys = (() => {
  let ctx = null;
  let musicNodes = null;
  let musicPulseTimer = null;
  let unlocked = false;

  function ensureCtx() {
    if (ctx) return ctx;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    return ctx;
  }

  function unlock() {
    if (unlocked) return;
    const c = ensureCtx();
    if (!c) return;
    if (c.state === "suspended") c.resume();
    unlocked = true;
    if (STATE.settings.music) startMusic();
  }

  /* ---------- LOW-LEVEL BEEP ---------- */
  function beep({ freq = 440, dur = 0.08, type = "square", vol = 0.15 } = {}) {
    if (!STATE.settings.sfx) return;
    const c = ensureCtx(); if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const now = c.currentTime;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + dur);
  }

  /* ---------- SFX ---------- */
  function click() { beep({ freq: 720, dur: 0.04, vol: 0.09 }); }
  function success() {
    beep({ freq: 660, dur: 0.07, vol: 0.16 });
    setTimeout(() => beep({ freq: 990, dur: 0.1, vol: 0.16 }), 70);
  }
  function fail() {
    beep({ freq: 180, dur: 0.14, type: "sawtooth", vol: 0.12 });
  }

  // Money counting — rapid ticks + final cha-ching
  function coins(amount = 10) {
    if (!STATE.settings.sfx) return;
    const ticks = Math.min(12, Math.max(5, Math.round(amount / 3)));
    for (let i = 0; i < ticks; i++) {
      setTimeout(() => {
        beep({
          freq: 1700 + Math.random() * 700 + i * 30,
          dur: 0.018,
          type: "square",
          vol: 0.13,
        });
      }, i * 30);
    }
    // Cha-ching finish
    setTimeout(() => {
      beep({ freq: 1318, dur: 0.06, type: "triangle", vol: 0.22 });
      setTimeout(() => beep({ freq: 1975, dur: 0.11, type: "triangle", vol: 0.22 }), 70);
    }, ticks * 30 + 60);
  }

  /* ---------- MUSIC (dark cyberpunk) ---------- */
  function startMusic() {
    if (musicNodes) return;
    const c = ensureCtx(); if (!c) return;

    const master = c.createGain();
    master.gain.value = 0.09;
    master.connect(c.destination);

    // sub drone — felt more than heard
    const subOsc = c.createOscillator();
    subOsc.type = "sine";
    subOsc.frequency.value = 27.5;
    const subGain = c.createGain();
    subGain.gain.value = 0.55;
    subOsc.connect(subGain);
    subGain.connect(master);

    // bass saw — through tight lowpass for darkness
    const bassLP = c.createBiquadFilter();
    bassLP.type = "lowpass";
    bassLP.frequency.value = 250;
    bassLP.Q.value = 6;
    const bassGain = c.createGain();
    bassGain.gain.value = 0.32;
    bassLP.connect(bassGain);
    bassGain.connect(master);

    const bassOsc = c.createOscillator();
    bassOsc.type = "sawtooth";
    bassOsc.frequency.value = 55;
    bassOsc.connect(bassLP);

    const bass2Osc = c.createOscillator();
    bass2Osc.type = "sawtooth";
    bass2Osc.frequency.value = 55.35;
    bass2Osc.connect(bassLP);

    // pad — barely audible, gives air
    const padOsc = c.createOscillator();
    padOsc.type = "triangle";
    padOsc.frequency.value = 220;
    const padLP = c.createBiquadFilter();
    padLP.type = "lowpass";
    padLP.frequency.value = 700;
    const padGain = c.createGain();
    padGain.gain.value = 0.09;
    padOsc.connect(padLP);
    padLP.connect(padGain);
    padGain.connect(master);

    // digital noise hiss
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = c.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const noiseBP = c.createBiquadFilter();
    noiseBP.type = "highpass";
    noiseBP.frequency.value = 3200;
    const noiseGain = c.createGain();
    noiseGain.gain.value = 0.035;
    noise.connect(noiseBP);
    noiseBP.connect(noiseGain);
    noiseGain.connect(master);

    // slow LFO — makes bass breathe
    const lfo = c.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.07;
    const lfoGain = c.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(bassLP.frequency);

    subOsc.start(); bassOsc.start(); bass2Osc.start();
    padOsc.start(); noise.start(); lfo.start();

    musicNodes = { master, subOsc, bassOsc, bass2Osc, padOsc, noise, lfo };

    // heartbeat pulse every ~2.2s
    musicPulseTimer = setInterval(() => {
      if (!STATE.settings.music) return;
      const now = c.currentTime;
      const ko = c.createOscillator();
      const kg = c.createGain();
      ko.type = "sine";
      ko.frequency.setValueAtTime(85, now);
      ko.frequency.exponentialRampToValueAtTime(32, now + 0.16);
      kg.gain.setValueAtTime(0.2, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      ko.connect(kg);
      kg.connect(master);
      ko.start(now);
      ko.stop(now + 0.22);
    }, 2200);
  }

  function stopMusic() {
    if (musicPulseTimer) { clearInterval(musicPulseTimer); musicPulseTimer = null; }
    if (!musicNodes) return;
    const { master, subOsc, bassOsc, bass2Osc, padOsc, noise, lfo } = musicNodes;
    try {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.5);
      setTimeout(() => {
        try {
          subOsc.stop(); bassOsc.stop(); bass2Osc.stop();
          padOsc.stop(); noise.stop(); lfo.stop();
        } catch {}
      }, 550);
    } catch {}
    musicNodes = null;
  }

  function setMusicEnabled(on) {
    if (on) { if (unlocked) startMusic(); }
    else stopMusic();
  }

  return { unlock, click, success, fail, coins, startMusic, stopMusic, setMusicEnabled };
})();