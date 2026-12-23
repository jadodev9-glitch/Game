/* Studio-Grade Procedural Web Audio Engine — Dual Reverb, Saturation, Layered Gunfire & Foley */
window.BreachAudio = (function () {
  let ctx = null;
  let master = null;
  let compressor = null;
  let dryBus = null;
  let gunBus = null;
  let indoorBus = null;
  let outdoorBus = null;
  let noiseBuf = null;
  let ambientGain = null;
  let ambientFilter = null;
  let droneGain = null;
  let volume = 0.75;
  let initialized = false;
  let isIndoorsNow = false;
  let lastHeart = 0;
  let lastClinkTime = 0;

  function makeSaturationCurve(amount = 24) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function makeImpulse(duration, decay, earlySpike = false) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        let v = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
        if (earlySpike && i < sr * 0.09) {
          // Discrete wall slapback spikes for tight concrete hallway realism
          if (i % Math.floor(sr * (ch === 0 ? 0.019 : 0.023)) < 3) v *= 2.4;
        }
        d[i] = v;
      }
    }
    return buf;
  }

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.14;

      master = ctx.createGain();
      master.gain.value = volume;
      compressor.connect(master);
      master.connect(ctx.destination);

      dryBus = ctx.createGain();
      dryBus.gain.value = 0.92;
      dryBus.connect(compressor);

      // Soft analog saturation bus so gunshots sound explosive, tight & weighty
      gunBus = ctx.createWaveShaper();
      gunBus.curve = makeSaturationCurve(22);
      gunBus.oversample = '2x';
      const gunGain = ctx.createGain();
      gunGain.gain.value = 0.96;
      gunBus.connect(gunGain);
      gunGain.connect(compressor);

      // Dual convolution spaces: concrete indoor stairwell vs open urban skyline
      indoorBus = ctx.createGain();
      indoorBus.gain.value = 0.08;
      const inConv = ctx.createConvolver();
      inConv.buffer = makeImpulse(1.05, 3.1, true);
      const inFilter = ctx.createBiquadFilter();
      inFilter.type = 'lowpass';
      inFilter.frequency.value = 2600;
      indoorBus.connect(inConv);
      inConv.connect(inFilter);
      inFilter.connect(compressor);

      outdoorBus = ctx.createGain();
      outdoorBus.gain.value = 0.28;
      const outConv = ctx.createConvolver();
      outConv.buffer = makeImpulse(2.15, 2.35, false);
      const outFilter = ctx.createBiquadFilter();
      outFilter.type = 'lowpass';
      outFilter.frequency.value = 1450;
      outdoorBus.connect(outConv);
      outConv.connect(outFilter);
      outFilter.connect(compressor);

      const sr = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, sr * 2.0, sr);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      // Exterior wind / city hum
      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = noiseBuf;
      ambSrc.loop = true;
      ambientFilter = ctx.createBiquadFilter();
      ambientFilter.type = 'lowpass';
      ambientFilter.frequency.value = 260;
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.045;
      ambSrc.connect(ambientFilter);
      ambientFilter.connect(ambientGain);
      ambientGain.connect(master);
      ambSrc.start();

      // Subtle low skyscraper HVAC drone indoors
      const droneOsc = ctx.createOscillator();
      droneOsc.type = 'triangle';
      droneOsc.frequency.value = 56;
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 110;
      droneGain = ctx.createGain();
      droneGain.gain.value = 0.002;
      droneOsc.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(master);
      droneOsc.start();

      initialized = true;
    } catch (e) {
      ctx = null;
    }
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.04);
  }

  function setEnvironment(isIndoors, altitudeRatio) {
    isIndoorsNow = !!isIndoors;
    if (!ctx || !indoorBus || !outdoorBus) return;
    const t = ctx.currentTime;
    indoorBus.gain.setTargetAtTime(isIndoors ? 0.44 : 0.04, t, 0.28);
    outdoorBus.gain.setTargetAtTime(isIndoors ? 0.08 : (0.28 + altitudeRatio * 0.16), t, 0.28);
    const windLevel = isIndoors ? (0.018 + altitudeRatio * 0.018) : (0.055 + altitudeRatio * 0.095);
    ambientGain.gain.setTargetAtTime(windLevel, t, 0.35);
    ambientFilter.frequency.setTargetAtTime(isIndoors ? 135 : (280 + altitudeRatio * 420), t, 0.35);
    if (droneGain) droneGain.gain.setTargetAtTime(isIndoors ? 0.022 : 0.001, t, 0.35);
  }

  function playNoise(freq, q, dur, gainVal, type = 'bandpass', startOffset = 0, useReverb = true, toGunBus = false, endFreq = null) {
    if (!ctx || !noiseBuf) return;
    const t = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(toGunBus && gunBus ? gunBus : dryBus);
    if (useReverb) {
      if (indoorBus) g.connect(indoorBus);
      if (outdoorBus) g.connect(outdoorBus);
    }
    src.start(t);
    src.stop(t + dur + 0.04);
  }

  function playTone(fStart, fEnd, dur, gainVal, wave = 'sine', startOffset = 0, toGunBus = false) {
    if (!ctx) return;
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(toGunBus && gunBus ? gunBus : dryBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  // Ultra-realistic layered firearm synthesis per weapon class
  function playShot(weaponId, distScale = 1.0, isEnemy = false) {
    if (!ctx || distScale <= 0.02) return;
    const d = Math.min(1, distScale);
    const v = d * (isEnemy ? 0.56 : 0.94);
    const distLP = 750 + d * 4200; // Distant shots authentically lose high end
    const pitchJitter = 0.95 + Math.random() * 0.1;

    if (weaponId === 'm4') {
      // Layer 1: Supersonic crack transient
      playNoise(4200 * pitchJitter, 1.4, 0.028, 0.42 * v, 'highpass', 0, false, true);
      // Layer 2: Suppressed tactical carbine gas punch (tight downward sweep)
      playNoise(Math.min(distLP, 2100 * pitchJitter), 0.75, 0.135, 0.62 * v, 'lowpass', 0, true, true, 320);
      // Layer 3: Chest-thumping sub pressure transient
      playTone(172 * pitchJitter, 42, 0.092, 0.68 * v, 'triangle', 0, true);
      // Layer 4: Mechanical bolt carrier reciprocation clack (24ms later)
      if (!isEnemy && d > 0.6) {
        playNoise(3400 * pitchJitter, 3.6, 0.026, 0.24 * v, 'bandpass', 0.022, false, false);
        playTone(1240 * pitchJitter, 580, 0.022, 0.1 * v, 'square', 0.024, false);
      }
      // Layer 5: Crisp acoustic hallway/skyline echo tail
      playNoise(1180 * pitchJitter, 0.95, 0.19, (isIndoorsNow ? 0.24 : 0.15) * v, 'bandpass', 0.088, true, false, 420);

    } else if (weaponId === 'mp7') {
      // Tight, blistering high-ROF suppressed PDW snap
      playNoise(5000 * pitchJitter, 1.8, 0.018, 0.34 * v, 'highpass', 0, false, true);
      playNoise(Math.min(distLP, 2650 * pitchJitter), 1.0, 0.082, 0.48 * v, 'bandpass', 0, true, true, 640);
      playTone(255 * pitchJitter, 76, 0.052, 0.42 * v, 'triangle', 0, true);
      if (!isEnemy && d > 0.6) {
        playNoise(4100 * pitchJitter, 4.0, 0.018, 0.18 * v, 'bandpass', 0.016, false, false);
      }

    } else if (weaponId === 'mk14') {
      // MASSIVE unsuppressed 7.62mm DMR cannon crack & rolling boom
      playNoise(3800 * pitchJitter, 0.9, 0.045, 0.68 * v, 'highpass', 0, false, true);
      playNoise(Math.min(distLP, 1650 * pitchJitter), 0.55, 0.26, 0.88 * v, 'lowpass', 0, true, true, 160);
      playNoise(2950 * pitchJitter, 0.95, 0.14, 0.56 * v, 'bandpass', 0.004, true, true, 540);
      playTone(134 * pitchJitter, 24, 0.22, 0.92 * v, 'sawtooth', 0, true);
      playTone(72 * pitchJitter, 22, 0.28, 0.72 * v, 'sine', 0, true);
      // Heavy stainless bolt slam
      if (!isEnemy && d > 0.5) {
        playNoise(2850 * pitchJitter, 2.8, 0.04, 0.32 * v, 'bandpass', 0.042, false, false);
        playTone(880 * pitchJitter, 340, 0.036, 0.16 * v, 'square', 0.044, false);
      }
      // Thundering distant canyon/stairwell echo boom
      playNoise(780 * pitchJitter, 0.65, 0.42, (isIndoorsNow ? 0.36 : 0.28) * v, 'lowpass', 0.125, true, false, 180);

    } else {
      // Crisp enemy/squad rifle report
      playNoise(Math.min(distLP, 1680 * pitchJitter), 0.8, 0.125, 0.44 * v, 'lowpass', 0, true, true, 300);
      playNoise(3100 * pitchJitter, 1.5, 0.04, 0.22 * v, 'bandpass', 0, false, true);
      playTone(158 * pitchJitter, 44, 0.088, 0.38 * v, 'triangle', 0, true);
    }
  }

  // Realistic spinning brass shell casing hitting floor
  function playCasingClink(surface = 'tile') {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - lastClinkTime < 0.055) return;
    lastClinkTime = now;
    const baseF = surface === 'stairs' ? 5400 : (surface === 'concrete' || surface === 'roof' ? 4900 : 4200);
    const j = baseF * (0.9 + Math.random() * 0.24);
    playTone(j, j * 0.94, 0.038, 0.046, 'sine', 0, false);
    playTone(j * 1.48, j * 1.42, 0.025, 0.028, 'triangle', 0.008, false);
    // Tiny secondary micro-bounce
    playTone(j * 1.05, j * 0.98, 0.024, 0.022, 'sine', 0.085 + Math.random() * 0.04, false);
  }

  function playDryFire() {
    playTone(1950, 820, 0.026, 0.15, 'square');
    playNoise(3600, 4.2, 0.018, 0.12, 'bandpass', 0, false);
  }

  function playReload(step) {
    if (step === 'out') {
      // Mag catch click + hollow metallic slide
      playTone(1120, 480, 0.032, 0.16, 'square', 0);
      playNoise(1850, 3.2, 0.095, 0.14, 'bandpass', 0.028, false, false, 980);
    } else if (step === 'in') {
      // Firm magazine seat thud + latch lock
      playNoise(680, 1.4, 0.075, 0.2, 'lowpass', 0, false);
      playTone(460, 1080, 0.055, 0.18, 'square', 0.03);
      playNoise(2600, 3.5, 0.038, 0.15, 'bandpass', 0.042, false);
    } else {
      // Two-stage charging handle rack / bolt release slam
      playNoise(2400, 2.2, 0.055, 0.22, 'bandpass', 0, false);
      playTone(760, 1480, 0.045, 0.14, 'sawtooth', 0.015);
      playNoise(3200, 2.0, 0.068, 0.26, 'bandpass', 0.082, false, false, 1600);
      playTone(1180, 540, 0.04, 0.18, 'square', 0.085);
    }
  }

  function playSwitch() {
    playNoise(1450, 2.0, 0.09, 0.12, 'bandpass', 0, false);
    playTone(320, 580, 0.055, 0.1, 'triangle', 0.02);
  }

  function playAds(enter) {
    playNoise(enter ? 1950 : 1200, 3.5, 0.045, 0.06, 'bandpass', 0, false);
    playTone(enter ? 520 : 410, enter ? 640 : 320, 0.04, 0.042, 'sine');
  }

  function playFootstep(surface, speedNorm) {
    if (!ctx) return;
    const v = 0.06 + speedNorm * 0.1;
    if (surface === 'stairs') {
      playNoise(1780 + Math.random() * 380, 3.4, 0.055, v * 0.92, 'bandpass');
      playTone(215 + Math.random() * 30, 92, 0.06, v * 0.9, 'triangle');
    } else if (surface === 'concrete') {
      playNoise(820 + Math.random() * 190, 1.5, 0.062, v * 0.88, 'lowpass');
      playTone(112, 52, 0.048, v * 0.5, 'sine');
    } else if (surface === 'roof') {
      playNoise(1040 + Math.random() * 220, 1.2, 0.068, v * 0.94, 'lowpass');
      playTone(95, 48, 0.048, v * 0.44, 'sine');
    } else {
      playNoise(540 + Math.random() * 150, 1.4, 0.058, v * 0.74, 'lowpass');
      playTone(94, 46, 0.045, v * 0.46, 'sine');
    }
  }

  function playJump() {
    playNoise(440, 1.2, 0.095, 0.13, 'lowpass');
    playTone(90, 170, 0.085, 0.11, 'sine');
  }

  function playLand() {
    playNoise(290, 0.8, 0.13, 0.25, 'lowpass');
    playTone(124, 36, 0.12, 0.26, 'sine');
  }

  function playDoor(open) {
    playTone(open ? 132 : 210, open ? 235 : 112, 0.3, 0.18, 'sawtooth');
    playNoise(650, 2.0, 0.28, 0.16, 'bandpass');
  }

  function playHit(isKill, isHead = false) {
    if (isHead) {
      playTone(2320, 1280, 0.082, 0.24, 'triangle');
      playNoise(3650, 2.6, 0.04, 0.16, 'bandpass', 0, false);
    } else {
      playTone(isKill ? 1360 : 980, isKill ? 640 : 520, isKill ? 0.11 : 0.05, isKill ? 0.22 : 0.13, 'triangle');
    }
    if (isKill) playTone(1880, 1420, 0.11, 0.14, 'sine', 0.048);
  }

  function playDamage() {
    playNoise(340, 0.8, 0.18, 0.36, 'lowpass');
    playTone(95, 34, 0.2, 0.38, 'sine');
  }

  function tickHeartbeat(hpPct) {
    if (!ctx || hpPct > 0.32) return;
    const now = ctx.currentTime;
    const interval = 0.45 + hpPct * 1.4;
    if (now - lastHeart < interval) return;
    lastHeart = now;
    playTone(62, 36, 0.12, 0.25 * (1 - hpPct / 0.35), 'sine', 0);
    playTone(54, 32, 0.15, 0.19 * (1 - hpPct / 0.35), 'sine', 0.17);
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
    playTone(1350, 2100, 0.04, 0.12, 'square'); // Pin pull metallic zing
    playNoise(950, 1.3, 0.16, 0.16, 'bandpass', 0.05);
  }

  function playBounce(intensity = 0.5) {
    playTone(760 + Math.random() * 240, 300, 0.048, 0.14 * intensity, 'triangle');
  }

  function playExplosion(distScale = 1.0) {
    if (!ctx) return;
    const v = Math.max(0.15, Math.min(1, distScale));
    // Shockwave transient + chest-rattling boom + roaring debris crackle
    playNoise(280, 0.4, 1.25, 0.96 * v, 'lowpass', 0, true, true, 65);
    playNoise(1500, 0.75, 0.48, 0.56 * v, 'bandpass', 0, true, true, 320);
    playTone(118, 19, 0.85, 0.95 * v, 'sawtooth', 0, true);
    playTone(64, 18, 1.1, 0.82 * v, 'sine', 0, true);
    // Falling concrete/glass debris crackles
    for (let i = 0; i < 4; i++) {
      playNoise(1800 + Math.random() * 1400, 2.2, 0.08, 0.16 * v, 'bandpass', 0.18 + i * 0.12 + Math.random() * 0.06, true, false);
    }
  }

  function playSmoke() {
    playNoise(2800, 0.55, 1.35, 0.24, 'bandpass');
    playNoise(1400, 0.5, 1.9, 0.16, 'lowpass', 0.2);
  }

  function playPickup() {
    playTone(620, 940, 0.08, 0.16, 'triangle');
    playTone(940, 1240, 0.1, 0.14, 'triangle', 0.08);
  }

  function playBreachHorn() {
    playTone(108, 162, 0.48, 0.24, 'sawtooth');
    playTone(216, 324, 0.58, 0.16, 'triangle', 0.18);
  }

  function playVictory() {
    const notes = [392, 494, 587, 784, 988];
    notes.forEach((n, i) => playTone(n, n * 1.006, 0.48, 0.15, 'triangle', i * 0.13));
  }

  return {
    init, setVolume, setEnvironment,
    playShot, playCasingClink, playDryFire, playReload, playSwitch, playAds,
    playFootstep, playJump, playLand, playDoor,
    playHit, playDamage, tickHeartbeat, playRadioChirp,
    playGrenadeThrow, playBounce, playExplosion, playSmoke,
    playPickup, playBreachHorn, playVictory
  };
})();
