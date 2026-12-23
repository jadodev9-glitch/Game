/* Procedural Web Audio Sound Engine with Indoor Reverb, Radio Comms & Heartbeat */
window.BreachAudio = (function () {
  let ctx = null;
  let master = null;
  let dryBus = null;
  let wetBus = null;
  let convolver = null;
  let noiseBuf = null;
  let ambientGain = null;
  let ambientFilter = null;
  let volume = 0.75;
  let initialized = false;
  let lastHeart = 0;

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);

      dryBus = ctx.createGain();
      dryBus.gain.value = 0.9;
      dryBus.connect(master);

      wetBus = ctx.createGain();
      wetBus.gain.value = 0.08;
      convolver = ctx.createConvolver();
      convolver.buffer = makeImpulse(1.45, 2.7);
      wetBus.connect(convolver);
      convolver.connect(master);

      const sr = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, sr * 1.6, sr);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = noiseBuf;
      ambSrc.loop = true;
      ambientFilter = ctx.createBiquadFilter();
      ambientFilter.type = 'lowpass';
      ambientFilter.frequency.value = 260;
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.04;
      ambSrc.connect(ambientFilter);
      ambientFilter.connect(ambientGain);
      ambientGain.connect(master);
      ambSrc.start();

      initialized = true;
    } catch (e) {
      ctx = null;
    }
  }

  function makeImpulse(duration, decay) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.04);
  }

  function setEnvironment(isIndoors, altitudeRatio) {
    if (!ctx || !wetBus) return;
    const t = ctx.currentTime;
    wetBus.gain.setTargetAtTime(isIndoors ? 0.36 : 0.1, t, 0.25);
    const windLevel = isIndoors ? (0.025 + altitudeRatio * 0.02) : (0.05 + altitudeRatio * 0.09);
    ambientGain.gain.setTargetAtTime(windLevel, t, 0.35);
    ambientFilter.frequency.setTargetAtTime(isIndoors ? 145 : (280 + altitudeRatio * 390), t, 0.35);
  }

  function playNoise(freq, q, dur, gainVal, type = 'bandpass', startOffset = 0, useReverb = true) {
    if (!ctx || !noiseBuf) return;
    const t = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dryBus);
    if (useReverb && wetBus) g.connect(wetBus);
    src.start(t);
    src.stop(t + dur + 0.04);
  }

  function playTone(fStart, fEnd, dur, gainVal, wave = 'sine', startOffset = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dryBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playShot(weaponId, distScale = 1.0, isEnemy = false) {
    if (!ctx || distScale <= 0.02) return;
    const v = Math.min(1, distScale) * (isEnemy ? 0.56 : 0.88);
    if (weaponId === 'm4') {
      playNoise(1380 + Math.random() * 260, 0.9, 0.135, 0.44 * v, 'lowpass');
      playNoise(3300, 1.8, 0.065, 0.27 * v, 'bandpass');
      playTone(175, 46, 0.095, 0.44 * v, 'triangle');
    } else if (weaponId === 'mp7') {
      playNoise(2150 + Math.random() * 320, 1.15, 0.08, 0.35 * v, 'bandpass');
      playTone(240, 82, 0.055, 0.26 * v, 'triangle');
    } else if (weaponId === 'mk14') {
      playNoise(880 + Math.random() * 140, 0.6, 0.26, 0.62 * v, 'lowpass');
      playNoise(2600, 1.0, 0.13, 0.4 * v, 'bandpass');
      playTone(122, 30, 0.2, 0.58 * v, 'sawtooth');
    } else {
      playNoise(1120 + Math.random() * 360, 0.8, 0.115, 0.34 * v, 'lowpass');
      playTone(148, 48, 0.08, 0.28 * v, 'triangle');
    }
    if (!isEnemy && distScale > 0.7) {
      setTimeout(() => playTone(5600 + Math.random() * 1200, 4200, 0.04, 0.038, 'sine'), 180 + Math.random() * 90);
    }
  }

  function playDryFire() {
    playTone(1600, 900, 0.03, 0.12, 'square');
  }

  function playReload(step) {
    if (step === 'out') {
      playTone(720, 320, 0.06, 0.15, 'square');
      playNoise(1800, 3.0, 0.05, 0.09, 'bandpass');
    } else if (step === 'in') {
      playTone(420, 920, 0.07, 0.17, 'square');
      playNoise(2400, 2.5, 0.06, 0.13, 'bandpass');
    } else {
      playNoise(2250, 1.8, 0.095, 0.2, 'bandpass');
      playTone(900, 1480, 0.055, 0.13, 'sawtooth');
    }
  }

  function playSwitch() {
    playNoise(1400, 2.2, 0.06, 0.1, 'bandpass');
    playTone(310, 540, 0.06, 0.09, 'triangle');
  }

  function playAds(enter) {
    playNoise(enter ? 1900 : 1200, 3.5, 0.04, 0.055, 'bandpass', 0, false);
    playTone(enter ? 520 : 410, enter ? 640 : 320, 0.04, 0.04, 'sine');
  }

  function playFootstep(surface, speedNorm) {
    if (!ctx) return;
    const v = 0.06 + speedNorm * 0.09;
    if (surface === 'stairs') {
      playNoise(1650 + Math.random() * 350, 3.5, 0.05, v * 0.9, 'bandpass');
      playTone(215 + Math.random() * 30, 92, 0.055, v * 0.85, 'triangle');
    } else if (surface === 'concrete') {
      playNoise(780 + Math.random() * 180, 1.5, 0.06, v * 0.85, 'lowpass');
      playTone(110, 55, 0.045, v * 0.45, 'sine');
    } else if (surface === 'roof') {
      playNoise(980 + Math.random() * 200, 1.2, 0.065, v * 0.9, 'lowpass');
    } else {
      playNoise(520 + Math.random() * 140, 1.4, 0.055, v * 0.72, 'lowpass');
      playTone(92, 46, 0.04, v * 0.42, 'sine');
    }
  }

  function playJump() {
    playNoise(420, 1.2, 0.09, 0.12, 'lowpass');
    playTone(90, 165, 0.08, 0.1, 'sine');
  }

  function playLand() {
    playNoise(280, 0.8, 0.12, 0.22, 'lowpass');
    playTone(120, 38, 0.11, 0.22, 'sine');
  }

  function playDoor(open) {
    playTone(open ? 140 : 210, open ? 235 : 118, 0.28, 0.16, 'sawtooth');
    playNoise(650, 2.0, 0.26, 0.14, 'bandpass');
  }

  function playHit(isKill, isHead = false) {
    if (isHead) {
      playTone(2150, 1280, 0.08, 0.22, 'triangle');
      playNoise(3400, 2.4, 0.04, 0.14, 'bandpass', 0, false);
    } else {
      playTone(isKill ? 1320 : 980, isKill ? 660 : 520, isKill ? 0.11 : 0.05, isKill ? 0.2 : 0.12, 'triangle');
    }
    if (isKill) playTone(1880, 1420, 0.1, 0.13, 'sine', 0.045);
  }

  function playDamage() {
    playNoise(340, 0.8, 0.16, 0.34, 'lowpass');
    playTone(95, 36, 0.18, 0.36, 'sine');
  }

  function tickHeartbeat(hpPct) {
    if (!ctx || hpPct > 0.32) return;
    const now = ctx.currentTime;
    const interval = 0.45 + hpPct * 1.4;
    if (now - lastHeart < interval) return;
    lastHeart = now;
    playTone(62, 38, 0.11, 0.24 * (1 - hpPct / 0.35), 'sine', 0);
    playTone(54, 34, 0.14, 0.18 * (1 - hpPct / 0.35), 'sine', 0.17);
  }

  function playRadioChirp(kind = 'clear') {
    if (!ctx) return;
    playNoise(2600, 3.8, 0.05, 0.08, 'bandpass', 0, false);
    if (kind === 'clear') {
      playTone(880, 1175, 0.11, 0.1, 'sine', 0.03);
      playTone(1175, 1480, 0.14, 0.09, 'sine', 0.12);
    } else if (kind === 'contact') {
      playTone(620, 440, 0.08, 0.08, 'square', 0.02);
    } else {
      playTone(1040, 1040, 0.05, 0.07, 'sine', 0.02);
    }
  }

  function playGrenadeThrow() {
    playTone(1200, 1800, 0.04, 0.1, 'square');
    playNoise(900, 1.4, 0.14, 0.14, 'bandpass', 0.04);
  }

  function playBounce(intensity = 0.5) {
    playTone(720 + Math.random() * 220, 310, 0.045, 0.12 * intensity, 'triangle');
  }

  function playExplosion(distScale = 1.0) {
    if (!ctx) return;
    const v = Math.max(0.15, Math.min(1, distScale));
    playNoise(340, 0.45, 1.0, 0.88 * v, 'lowpass');
    playNoise(1200, 0.8, 0.38, 0.44 * v, 'bandpass');
    playTone(112, 20, 0.78, 0.9 * v, 'sawtooth');
  }

  function playSmoke() {
    playNoise(2600, 0.6, 1.3, 0.22, 'bandpass');
    playNoise(1400, 0.5, 1.8, 0.15, 'lowpass', 0.2);
  }

  function playPickup() {
    playTone(620, 940, 0.08, 0.16, 'triangle');
    playTone(940, 1240, 0.1, 0.14, 'triangle', 0.08);
  }

  function playBreachHorn() {
    playTone(110, 165, 0.45, 0.22, 'sawtooth');
    playTone(220, 330, 0.55, 0.14, 'triangle', 0.18);
  }

  function playVictory() {
    const notes = [392, 494, 587, 784, 988];
    notes.forEach((n, i) => playTone(n, n * 1.006, 0.48, 0.15, 'triangle', i * 0.13));
  }

  return {
    init, setVolume, setEnvironment,
    playShot, playDryFire, playReload, playSwitch, playAds,
    playFootstep, playJump, playLand, playDoor,
    playHit, playDamage, tickHeartbeat, playRadioChirp,
    playGrenadeThrow, playBounce, playExplosion, playSmoke,
    playPickup, playBreachHorn, playVictory
  };
})();
