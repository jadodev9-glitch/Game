/* Procedural PBR CanvasTexture Generator (Albedo + Bump + Roughness, 100% offline) */
window.BreachTextures = (function () {
  const cache = {};

  function mkCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function toTex(canvas, rx = 1, ry = 1, isColor = true) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    if (isColor && THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  function speckle(ctx, w, h, count, minA, maxA, dark = true, maxSz = 2.6) {
    for (let i = 0; i < count; i++) {
      const a = minA + Math.random() * (maxA - minA);
      ctx.fillStyle = dark ? `rgba(0,0,0,${a.toFixed(3)})` : `rgba(255,255,255,${a.toFixed(3)})`;
      const s = 0.8 + Math.random() * maxSz;
      ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }

  function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeSky() {
    const c = mkCanvas(1024, 512);
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#04070e');
    g.addColorStop(0.24, '#081020');
    g.addColorStop(0.42, '#11223a');
    g.addColorStop(0.51, '#24344d');
    g.addColorStop(0.565, '#4b3b3b');
    g.addColorStop(0.605, '#7a4a33');
    g.addColorStop(0.65, '#2b2224');
    g.addColorStop(0.76, '#0d121a');
    g.addColorStop(1.0, '#06080d');
    x.fillStyle = g;
    x.fillRect(0, 0, 1024, 512);

    // Subtle sunset-amber horizon band glow
    const hg = x.createRadialGradient(320, 305, 10, 320, 305, 340);
    hg.addColorStop(0, 'rgba(255,168,94,0.28)');
    hg.addColorStop(0.5, 'rgba(180,98,64,0.10)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = hg;
    x.fillRect(0, 160, 1024, 240);

    // Layered soft volumetric cloud wisps
    const rng = seededRand(42);
    for (let i = 0; i < 65; i++) {
      const cx = rng() * 1024;
      const cy = 120 + rng() * 185;
      const rx = 50 + rng() * 120;
      const ry = 8 + rng() * 24;
      const warm = cy > 250;
      const rg = x.createRadialGradient(cx, cy, 2, cx, cy, rx);
      rg.addColorStop(0, warm ? 'rgba(220,145,110,0.085)' : 'rgba(120,152,192,0.07)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.save();
      x.translate(cx, cy);
      x.scale(1, ry / rx);
      x.fillStyle = rg;
      x.beginPath();
      x.arc(0, 0, rx, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }

    // Crisp starfield in upper zenith
    for (let i = 0; i < 420; i++) {
      const sx = rng() * 1024;
      const sy = rng() * 215;
      const a = Math.pow(1 - sy / 220, 1.2) * (0.28 + rng() * 0.72);
      const tint = rng() > 0.75 ? '210,232,255' : (rng() > 0.5 ? '255,244,220' : '240,246,255');
      x.fillStyle = `rgba(${tint},${a.toFixed(2)})`;
      const sz = rng() > 0.9 ? 2.2 : (rng() > 0.65 ? 1.4 : 1);
      x.fillRect(sx, sy, sz, sz);
    }

    const t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeFacade(bumpOnly = false) {
    const c = mkCanvas(512, 512);
    const x = c.getContext('2d');
    const rng = seededRand(1337);

    if (bumpOnly) {
      x.fillStyle = '#505050'; // Recessed glass base
      x.fillRect(0, 0, 512, 512);
    } else {
      x.fillStyle = '#0e151e';
      x.fillRect(0, 0, 512, 512);
    }

    const rows = 8, cols = 8;
    const rw = 512 / cols, rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      const ry = r * rh;
      if (bumpOnly) {
        x.fillStyle = '#d8d8d8';
        x.fillRect(0, ry, 512, rh * 0.28);
        x.fillStyle = '#9a9a9a';
        x.fillRect(0, ry + rh * 0.28, 512, 3);
      } else {
        // Spandrel metallic panel with vertical shading
        const spG = x.createLinearGradient(0, ry, 0, ry + rh * 0.28);
        spG.addColorStop(0, '#27313f');
        spG.addColorStop(0.5, '#19212c');
        spG.addColorStop(1, '#121820');
        x.fillStyle = spG;
        x.fillRect(0, ry, 512, rh * 0.28);
        // Subtle architectural brass trim line
        x.fillStyle = 'rgba(218,180,68,0.42)';
        x.fillRect(0, ry + rh * 0.245, 512, 2.2);
      }

      for (let col = 0; col < cols; col++) {
        const px = col * rw + 4.5, py = ry + rh * 0.295;
        const pw = rw - 9, ph = rh * 0.655;
        if (bumpOnly) continue;

        const lit = rng();
        const wg = x.createLinearGradient(px, py, px, py + ph);
        if (lit > 0.72) {
          // Warm interior lit office with ceiling strip & furniture silhouette
          wg.addColorStop(0.0, 'rgba(255,232,168,0.82)');
          wg.addColorStop(0.28, 'rgba(220,182,110,0.52)');
          wg.addColorStop(0.68, 'rgba(92,78,56,0.38)');
          wg.addColorStop(1.0, 'rgba(20,24,30,0.88)');
        } else if (lit > 0.56) {
          // Cool daylight LED office
          wg.addColorStop(0.0, 'rgba(182,222,255,0.74)');
          wg.addColorStop(0.32, 'rgba(104,158,204,0.42)');
          wg.addColorStop(0.7, 'rgba(34,52,72,0.55)');
          wg.addColorStop(1.0, 'rgba(14,20,28,0.92)');
        } else if (lit > 0.42) {
          // Dim moody twilight reflection
          wg.addColorStop(0.0, 'rgba(66,94,126,0.52)');
          wg.addColorStop(0.55, 'rgba(26,40,58,0.86)');
          wg.addColorStop(1.0, 'rgba(10,16,24,0.96)');
        } else {
          // Dark tinted glass
          wg.addColorStop(0.0, 'rgba(34,50,70,0.88)');
          wg.addColorStop(0.5, 'rgba(14,22,32,0.95)');
          wg.addColorStop(1.0, 'rgba(8,12,18,0.98)');
        }
        x.fillStyle = wg;
        x.fillRect(px, py, pw, ph);

        // Interior blinds / ceiling fixture bars
        if (lit > 0.56) {
          x.fillStyle = 'rgba(255,255,255,0.32)';
          x.fillRect(px + 6, py + 4, pw - 12, 3);
          if (rng() > 0.45) {
            x.fillStyle = 'rgba(10,14,20,0.36)';
            const bh = ph * (0.28 + rng() * 0.25);
            x.fillRect(px, py + ph - bh, pw, bh);
          }
          // Subtle desk / pillar silhouette
          x.fillStyle = 'rgba(12,16,22,0.45)';
          x.fillRect(px + rng() * pw * 0.45, py + ph * 0.62, pw * 0.35, ph * 0.38);
        }

        // Diagonal glass reflection glint
        x.save();
        x.beginPath();
        x.rect(px, py, pw, ph);
        x.clip();
        x.fillStyle = 'rgba(180,215,255,0.08)';
        x.beginPath();
        x.moveTo(px - 4, py);
        x.lineTo(px + pw * 0.45, py);
        x.lineTo(px + pw * 0.12, py + ph);
        x.lineTo(px - 4, py + ph);
        x.closePath();
        x.fill();
        x.restore();

        // Thin horizontal transom
        x.fillStyle = 'rgba(10,14,20,0.55)';
        x.fillRect(px, py + ph * 0.52, pw, 1.5);
      }

      // Vertical mullions
      for (let col = 0; col <= cols; col++) {
        if (bumpOnly) {
          x.fillStyle = '#f2f2f2';
          x.fillRect(col * rw - 3, 0, 6, 512);
        } else {
          x.fillStyle = '#0d1219';
          x.fillRect(col * rw - 3.5, 0, 7, 512);
          x.fillStyle = 'rgba(160,180,205,0.16)';
          x.fillRect(col * rw - 1, 0, 1.5, 512);
        }
      }
    }
    return toTex(c, 2, 7, !bumpOnly);
  }

  function makeCityWindow(variant) {
    const c = mkCanvas(256, 512);
    const x = c.getContext('2d');
    const rng = seededRand(900 + variant * 173);
    const baseColors = ['#0c121b', '#12141a', '#0f161f'];
    const bandColors = ['#182230', '#21232b', '#16202a'];
    x.fillStyle = baseColors[variant % 3];
    x.fillRect(0, 0, 256, 512);

    const cols = variant === 1 ? 8 : 6;
    const rows = 20;
    const cw = 256 / cols, rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      x.fillStyle = bandColors[variant % 3];
      x.fillRect(0, r * rh, 256, rh * 0.34);
      const litBand = rng() > 0.65;
      for (let col = 0; col < cols; col++) {
        const p = rng();
        if (litBand ? p > 0.35 : p > 0.62) {
          const isWarm = variant === 1 ? rng() > 0.25 : (variant === 2 ? rng() > 0.65 : rng() > 0.45);
          const colStr = isWarm
            ? `rgba(${225 + Math.floor(rng() * 30)},${185 + Math.floor(rng() * 32)},${110 + Math.floor(rng() * 30)},${(0.38 + rng() * 0.45).toFixed(2)})`
            : `rgba(${125 + Math.floor(rng() * 40)},${178 + Math.floor(rng() * 45)},235,${(0.30 + rng() * 0.40).toFixed(2)})`;
          x.fillStyle = colStr;
          x.fillRect(col * cw + 4, r * rh + rh * 0.4, cw - 8, rh * 0.46);
        } else {
          x.fillStyle = 'rgba(20,30,44,0.85)';
          x.fillRect(col * cw + 4, r * rh + rh * 0.4, cw - 8, rh * 0.46);
        }
      }
    }
    return toTex(c, 1, 2);
  }

  function get(name) {
    if (cache[name]) return cache[name];
    let tex = null;

    if (name === 'sky') {
      tex = makeSky();
    } else if (name === 'facade') {
      tex = makeFacade(false);
    } else if (name === 'facadeBump') {
      tex = makeFacade(true);
    } else if (name === 'concrete') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#323a46';
      x.fillRect(0, 0, 512, 512);
      speckle(x, 512, 512, 6500, 0.03, 0.14, true, 3.2);
      speckle(x, 512, 512, 3200, 0.02, 0.08, false, 2.2);
      x.strokeStyle = 'rgba(10,14,18,0.52)';
      x.lineWidth = 3;
      x.strokeRect(1.5, 1.5, 509, 253);
      x.strokeRect(1.5, 257.5, 509, 253);
      x.beginPath(); x.moveTo(256, 0); x.lineTo(256, 512); x.stroke();
      // Subtle vertical rain/age streaks
      for (let i = 0; i < 24; i++) {
        const sx = Math.random() * 512;
        const sg = x.createLinearGradient(sx, 0, sx, 160 + Math.random() * 200);
        sg.addColorStop(0, 'rgba(0,0,0,0.14)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = sg;
        x.fillRect(sx, 0, 4 + Math.random() * 8, 360);
      }
      x.fillStyle = 'rgba(8,10,14,0.58)';
      [[44, 44], [212, 44], [300, 44], [468, 44], [44, 212], [212, 212], [300, 212], [468, 212],
       [44, 300], [212, 300], [300, 300], [468, 300], [44, 468], [212, 468], [300, 468], [468, 468]].forEach(([px, py]) => {
        x.beginPath(); x.arc(px, py, 3.2, 0, Math.PI * 2); x.fill();
      });
      tex = toTex(c, 2, 2);
    } else if (name === 'concreteBump') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#808080';
      x.fillRect(0, 0, 256, 256);
      speckle(x, 256, 256, 3600, 0.08, 0.25, true, 2.2);
      speckle(x, 256, 256, 2200, 0.06, 0.18, false, 1.8);
      x.strokeStyle = '#202020';
      x.lineWidth = 3;
      x.strokeRect(1, 1, 254, 126);
      x.strokeRect(1, 129, 254, 126);
      tex = toTex(c, 2, 2, false);
    } else if (name === 'slate') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      const rng = seededRand(55);
      x.fillStyle = '#151c24';
      x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const sh = 24 + Math.floor(rng() * 16);
          const g = x.createLinearGradient(i * 128, j * 128, (i + 1) * 128, (j + 1) * 128);
          g.addColorStop(0, `rgb(${sh + 4},${sh + 10},${sh + 19})`);
          g.addColorStop(1, `rgb(${sh - 2},${sh + 3},${sh + 10})`);
          x.fillStyle = g;
          x.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
          x.strokeStyle = 'rgba(255,255,255,0.04)';
          x.lineWidth = 1.5;
          x.strokeRect(i * 128 + 4, j * 128 + 4, 120, 120);
        }
      }
      speckle(x, 512, 512, 2200, 0.02, 0.08, false, 2);
      tex = toTex(c, 4, 4);
    } else if (name === 'lobbyFloor') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      const rng = seededRand(77);
      x.fillStyle = '#141920';
      x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          const alt = (i + j) % 2 === 0;
          const g = x.createLinearGradient(i * 256, j * 256, (i + 1) * 256, (j + 1) * 256);
          g.addColorStop(0, alt ? '#36414f' : '#232c37');
          g.addColorStop(1, alt ? '#252e39' : '#182029');
          x.fillStyle = g;
          x.fillRect(i * 256 + 4, j * 256 + 4, 248, 248);
          x.strokeStyle = 'rgba(218,180,68,0.28)';
          x.lineWidth = 2.5;
          x.strokeRect(i * 256 + 12, j * 256 + 12, 232, 232);
        }
      }
      // Crisp marble veining
      for (let i = 0; i < 28; i++) {
        x.strokeStyle = i % 3 === 0 ? 'rgba(218,185,95,0.065)' : 'rgba(255,255,255,0.055)';
        x.lineWidth = 0.8 + rng() * 1.8;
        x.beginPath();
        x.moveTo(rng() * 512, rng() * 512);
        x.bezierCurveTo(rng() * 512, rng() * 512, rng() * 512, rng() * 512, rng() * 512, rng() * 512);
        x.stroke();
      }
      tex = toTex(c, 6, 6);
    } else if (name === 'officeFloor') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#20262e';
      x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const v = 33 + ((i + j) % 2) * 8;
          x.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
          x.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
          // Subtle directional carpet weave lines
          x.strokeStyle = 'rgba(255,255,255,0.025)';
          x.lineWidth = 1;
          const horiz = (i + j) % 2 === 0;
          for (let k = 8; k < 124; k += 8) {
            x.beginPath();
            if (horiz) { x.moveTo(i * 128 + 2, j * 128 + k); x.lineTo(i * 128 + 126, j * 128 + k); }
            else { x.moveTo(i * 128 + k, j * 128 + 2); x.lineTo(i * 128 + k, j * 128 + 126); }
            x.stroke();
          }
        }
      }
      speckle(x, 512, 512, 3600, 0.03, 0.1, true, 2);
      tex = toTex(c, 7, 6);
    } else if (name === 'ceiling') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#222831';
      x.fillRect(0, 0, 256, 256);
      x.strokeStyle = '#12161c';
      x.lineWidth = 5;
      for (let i = 0; i <= 256; i += 64) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke();
        x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke();
      }
      speckle(x, 256, 256, 800, 0.02, 0.06, false, 1.5);
      tex = toTex(c, 8, 7);
    } else if (name === 'stair') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#151a22';
      x.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        x.fillStyle = '#262e39';
        x.fillRect(0, y, 256, 27);
        // Anti-slip brushed treads
        x.fillStyle = 'rgba(255,255,255,0.055)';
        x.fillRect(0, y + 3, 256, 2);
        x.fillRect(0, y + 8, 256, 1.5);
        x.fillRect(0, y + 13, 256, 1.5);
        // Gold luminous nosing strip
        x.fillStyle = 'rgba(222,186,62,0.9)';
        x.fillRect(0, y + 23, 256, 4);
      }
      speckle(x, 256, 256, 700, 0.02, 0.08, false, 1.8);
      tex = toTex(c, 1, 2);
    } else if (name === 'asphalt') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#161a20';
      x.fillRect(0, 0, 512, 512);
      speckle(x, 512, 512, 9500, 0.04, 0.16, false, 2.2);
      speckle(x, 512, 512, 9500, 0.04, 0.18, true, 2.4);
      // Subtle weathered cracks
      const rng = seededRand(202);
      x.strokeStyle = 'rgba(8,10,14,0.6)';
      x.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        let cx = rng() * 512, cy = rng() * 512;
        x.beginPath(); x.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rng() - 0.5) * 44; cy += (rng() - 0.5) * 44;
          x.lineTo(cx, cy);
        }
        x.stroke();
      }
      tex = toTex(c, 8, 4);
    } else if (name === 'asphaltRough') {
      // Wet rain puddles -> glossy dark patches, rough damp asphalt elsewhere
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#c8c8c8';
      x.fillRect(0, 0, 512, 512);
      const rng = seededRand(303);
      for (let i = 0; i < 14; i++) {
        const px = rng() * 512, py = rng() * 512, pr = 35 + rng() * 75;
        const g = x.createRadialGradient(px, py, 6, px, py, pr);
        g.addColorStop(0, 'rgba(28,28,28,0.88)');
        g.addColorStop(0.6, 'rgba(60,60,60,0.45)');
        g.addColorStop(1, 'rgba(200,200,200,0)');
        x.fillStyle = g;
        x.beginPath(); x.arc(px, py, pr, 0, Math.PI * 2); x.fill();
      }
      tex = toTex(c, 8, 4, false);
    } else if (name === 'sidewalk') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#363f4a';
      x.fillRect(0, 0, 512, 512);
      x.strokeStyle = 'rgba(15,20,26,0.68)';
      x.lineWidth = 4;
      for (let i = 0; i <= 512; i += 64) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke();
        x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke();
      }
      speckle(x, 512, 512, 4200, 0.03, 0.1, true, 2.2);
      speckle(x, 512, 512, 1600, 0.02, 0.06, false, 1.8);
      tex = toTex(c, 10, 6);
    } else if (name === 'server') {
      const c = mkCanvas(256, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#0e1319';
      x.fillRect(0, 0, 256, 512);
      const rng = seededRand(808);
      for (let y = 16; y < 496; y += 22) {
        x.fillStyle = '#19212c';
        x.fillRect(14, y, 228, 16);
        x.fillStyle = '#0a0e13';
        x.fillRect(20, y + 3, 72, 10);
        for (let k = 0; k < 8; k++) {
          const r = rng();
          x.fillStyle = r > 0.72 ? '#38bdf8' : (r > 0.52 ? '#3fbf7f' : (r > 0.34 ? '#d4af37' : '#26313f'));
          x.fillRect(104 + k * 17, y + 5, 10, 6);
        }
      }
      tex = toTex(c, 1, 1);
    } else if (name === 'wood') {
      const c = mkCanvas(512, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#533926';
      x.fillRect(0, 0, 512, 256);
      for (let y = 0; y < 256; y += 2) {
        x.fillStyle = `rgba(22,11,5,${(0.04 + Math.random() * 0.16).toFixed(2)})`;
        x.fillRect(0, y, 512, 2);
      }
      for (let i = 0; i < 18; i++) {
        x.strokeStyle = 'rgba(130,88,52,0.12)';
        x.lineWidth = 2;
        x.beginPath();
        const yy = Math.random() * 256;
        x.moveTo(0, yy);
        x.bezierCurveTo(170, yy + (Math.random() - 0.5) * 18, 340, yy + (Math.random() - 0.5) * 18, 512, yy);
        x.stroke();
      }
      tex = toTex(c, 1, 1);
    } else if (name === 'helipad') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#1b2129';
      x.fillRect(0, 0, 512, 512);
      speckle(x, 512, 512, 4200, 0.03, 0.11, true, 2.2);
      // Hazard diagonal border stripes
      x.strokeStyle = 'rgba(218,180,62,0.45)';
      x.lineWidth = 8;
      x.strokeRect(18, 18, 476, 476);
      x.strokeStyle = '#d4af37';
      x.lineWidth = 24;
      x.beginPath(); x.arc(256, 256, 200, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.28)';
      x.lineWidth = 4;
      x.setLineDash([20, 14]);
      x.beginPath(); x.arc(256, 256, 165, 0, Math.PI * 2); x.stroke();
      x.setLineDash([]);
      // Bold crisp "H"
      x.fillStyle = '#eaf0f6';
      x.fillRect(166, 134, 40, 244);
      x.fillRect(306, 134, 40, 244);
      x.fillRect(166, 236, 180, 42);
      tex = toTex(c, 1, 1);
    } else if (name === 'cityWindow') {
      tex = makeCityWindow(0);
    } else if (name === 'cityWindowB') {
      tex = makeCityWindow(1);
    } else if (name === 'cityWindowC') {
      tex = makeCityWindow(2);
    } else if (name === 'gunMetal') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#1c222a';
      x.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 2) {
        x.fillStyle = `rgba(255,255,255,${(Math.random() * 0.045).toFixed(3)})`;
        x.fillRect(0, y, 256, 1);
      }
      speckle(x, 256, 256, 1000, 0.02, 0.08, true, 2);
      tex = toTex(c, 1, 1);
    } else if (name === 'brushedMetal') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#4f5b69';
      x.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y++) {
        const a = Math.random() * 0.08;
        x.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(0,0,0,${(a * 0.8).toFixed(3)})`;
        x.fillRect(0, y, 256, 1);
      }
      tex = toTex(c, 1, 1);
    } else if (name === 'hazardStripe') {
      const c = mkCanvas(256, 64);
      const x = c.getContext('2d');
      x.fillStyle = '#d9a72e';
      x.fillRect(0, 0, 256, 64);
      x.fillStyle = '#14171c';
      for (let i = -64; i < 320; i += 36) {
        x.beginPath();
        x.moveTo(i, 64);
        x.lineTo(i + 18, 64);
        x.lineTo(i + 44, 0);
        x.lineTo(i + 26, 0);
        x.closePath();
        x.fill();
      }
      tex = toTex(c, 2, 1);
    } else if (name === 'marbleWall') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      const rng = seededRand(404);
      x.fillStyle = '#1a222d';
      x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 40; i++) {
        x.strokeStyle = i % 4 === 0 ? 'rgba(218,185,95,0.12)' : 'rgba(200,218,236,0.065)';
        x.lineWidth = 0.8 + rng() * 2.2;
        x.beginPath();
        x.moveTo(rng() * 512, rng() * 512);
        x.bezierCurveTo(rng() * 512, rng() * 512, rng() * 512, rng() * 512, rng() * 512, rng() * 512);
        x.stroke();
      }
      x.strokeStyle = 'rgba(218,180,68,0.22)';
      x.lineWidth = 2;
      x.strokeRect(4, 4, 248, 504);
      x.strokeRect(260, 4, 248, 504);
      tex = toTex(c, 2, 1);
    }

    cache[name] = tex;
    return tex;
  }

  function makeSignTexture(topText, botText, accent = '#d4af37') {
    const c = mkCanvas(512, 128);
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#0f161f');
    g.addColorStop(1, '#080c12');
    x.fillStyle = g;
    x.fillRect(0, 0, 512, 128);
    x.strokeStyle = accent;
    x.lineWidth = 4;
    x.strokeRect(6, 6, 500, 116);
    x.fillStyle = accent;
    x.fillRect(6, 6, 10, 116);
    x.fillRect(496, 6, 10, 116);
    x.font = 'bold 52px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.shadowColor = accent;
    x.shadowBlur = 10;
    x.fillText(topText, 256, botText ? 48 : 66);
    x.shadowBlur = 0;
    if (botText) {
      x.fillStyle = '#dce6f0';
      x.font = 'bold 23px "Segoe UI", Arial, sans-serif';
      x.fillText(botText, 256, 94);
    }
    const t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeExitSignTexture() {
    const c = mkCanvas(256, 96);
    const x = c.getContext('2d');
    x.fillStyle = '#0c1614';
    x.fillRect(0, 0, 256, 96);
    x.strokeStyle = '#3fbf7f';
    x.lineWidth = 5;
    x.strokeRect(5, 5, 246, 86);
    x.fillStyle = '#5eeaa3';
    x.font = 'bold 54px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.shadowColor = '#3fbf7f';
    x.shadowBlur = 16;
    x.fillText('EXIT ▲', 128, 50);
    x.shadowBlur = 0;
    const t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeEnvCanvas() {
    const c = mkCanvas(512, 256);
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#091322');
    g.addColorStop(0.32, '#1f3658');
    g.addColorStop(0.48, '#5c667d');
    g.addColorStop(0.54, '#d9985a');
    g.addColorStop(0.60, '#5a3f34');
    g.addColorStop(0.75, '#19222f');
    g.addColorStop(1.0, '#0b0f14');
    x.fillStyle = g;
    x.fillRect(0, 0, 512, 256);
    // Bright sunset specular lobe for realistic glass & brass highlights
    const sun = x.createRadialGradient(160, 128, 4, 160, 128, 95);
    sun.addColorStop(0, 'rgba(255,230,180,0.92)');
    sun.addColorStop(0.35, 'rgba(255,175,95,0.45)');
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = sun;
    x.fillRect(0, 32, 340, 180);
    // Subtle city glow dots along horizon
    const rng = seededRand(777);
    for (let i = 0; i < 90; i++) {
      x.fillStyle = rng() > 0.5 ? 'rgba(255,214,132,0.35)' : 'rgba(130,196,255,0.32)';
      x.fillRect(rng() * 512, 130 + rng() * 38, 2 + rng() * 4, 2 + rng() * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeLogoTexture(title, sub) {
    const c = mkCanvas(512, 128);
    const x = c.getContext('2d');
    x.clearRect(0, 0, 512, 128);
    x.fillStyle = 'rgba(10,14,20,0.45)';
    x.fillRect(8, 12, 496, 104);
    x.strokeStyle = '#f5d466';
    x.lineWidth = 3;
    x.strokeRect(8, 12, 496, 104);
    x.font = 'bold 64px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff3d0';
    x.shadowColor = '#f5c242';
    x.shadowBlur = 22;
    x.fillText(title, 256, 56);
    x.shadowBlur = 0;
    if (sub) {
      x.fillStyle = '#e8c458';
      x.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      x.fillText(sub, 256, 98);
    }
    const t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  return { get, makeSignTexture, makeExitSignTexture, makeLogoTexture, makeEnvTexture: makeEnvCanvas };
})();
