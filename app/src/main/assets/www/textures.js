/* Procedural PBR CanvasTexture Generator (Zero external assets required) */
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

  function speckle(ctx, w, h, count, minA, maxA, dark = true) {
    for (let i = 0; i < count; i++) {
      const a = minA + Math.random() * (maxA - minA);
      ctx.fillStyle = dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
      const s = 1 + Math.random() * 2.5;
      ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  }

  function get(name) {
    if (cache[name]) return cache[name];
    let tex = null;

    if (name === 'sky') {
      // Rich twilight-night metropolitan sky dome with subtle horizon amber glow & crisp stars
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0.0, '#05080f');
      g.addColorStop(0.32, '#0b1322');
      g.addColorStop(0.50, '#162438');
      g.addColorStop(0.58, '#2b3240');
      g.addColorStop(0.64, '#3a2e28');
      g.addColorStop(0.75, '#131720');
      g.addColorStop(1.0, '#090c12');
      x.fillStyle = g;
      x.fillRect(0, 0, 512, 512);
      // Soft atmospheric clouds
      for (let i = 0; i < 24; i++) {
        const cx = Math.random() * 512;
        const cy = 140 + Math.random() * 145;
        const rg = x.createRadialGradient(cx, cy, 4, cx, cy, 42 + Math.random() * 60);
        rg.addColorStop(0, 'rgba(120,145,175,0.065)');
        rg.addColorStop(1, 'rgba(120,145,175,0)');
        x.fillStyle = rg;
        x.fillRect(cx - 110, cy - 30, 220, 60);
      }
      // Subtle stars in upper zenith
      for (let i = 0; i < 240; i++) {
        const sx = Math.random() * 512;
        const sy = Math.random() * 225;
        const a = (1 - sy / 230) * (0.25 + Math.random() * 0.65);
        x.fillStyle = `rgba(235,244,255,${a.toFixed(2)})`;
        const sz = Math.random() > 0.85 ? 2 : 1;
        x.fillRect(sx, sy, sz, sz);
      }
      tex = new THREE.CanvasTexture(c);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    } else if (name === 'facade') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#121922';
      x.fillRect(0, 0, 512, 512);
      const rows = 8, cols = 8;
      const rw = 512 / cols, rh = 512 / rows;
      for (let r = 0; r < rows; r++) {
        x.fillStyle = '#1d2530';
        x.fillRect(0, r * rh, 512, rh * 0.27);
        x.fillStyle = 'rgba(212,175,55,0.28)';
        x.fillRect(0, r * rh + rh * 0.25, 512, 2);
        for (let col = 0; col < cols; col++) {
          const lit = Math.random();
          let fill;
          if (lit > 0.70) fill = 'rgba(238,206,132,0.58)';
          else if (lit > 0.54) fill = 'rgba(130,180,224,0.40)';
          else fill = 'rgba(24,38,54,0.92)';
          const px = col * rw + 5, py = r * rh + rh * 0.30;
          const pw = rw - 10, ph = rh * 0.64;
          const g = x.createLinearGradient(px, py, px, py + ph);
          g.addColorStop(0, fill);
          g.addColorStop(0.55, lit > 0.54 ? 'rgba(90,115,140,0.24)' : 'rgba(16,24,34,0.94)');
          g.addColorStop(1, 'rgba(10,16,24,0.97)');
          x.fillStyle = g;
          x.fillRect(px, py, pw, ph);
          // Diagonal curtain-wall sheen
          x.fillStyle = 'rgba(255,255,255,0.065)';
          x.fillRect(px + 2, py + 2, pw * 0.3, ph - 4);
        }
        for (let col = 0; col <= cols; col++) {
          x.fillStyle = '#0e131b';
          x.fillRect(col * rw - 3, 0, 6, 512);
        }
      }
      tex = toTex(c, 2, 7);
    } else if (name === 'concrete') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#2d343e';
      x.fillRect(0, 0, 256, 256);
      speckle(x, 256, 256, 2800, 0.03, 0.14, true);
      speckle(x, 256, 256, 1400, 0.02, 0.09, false);
      x.strokeStyle = 'rgba(10,14,18,0.48)';
      x.lineWidth = 2;
      x.strokeRect(1, 1, 254, 126);
      x.strokeRect(1, 129, 254, 126);
      // Tie-rod holes
      x.fillStyle = 'rgba(8,10,14,0.5)';
      [[32, 32], [224, 32], [32, 96], [224, 96], [32, 160], [224, 160], [32, 224], [224, 224]].forEach(([px, py]) => {
        x.beginPath(); x.arc(px, py, 2.5, 0, Math.PI * 2); x.fill();
      });
      tex = toTex(c, 2, 2);
    } else if (name === 'slate') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#182029';
      x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const shade = 20 + Math.floor(Math.random() * 14);
          x.fillStyle = `rgb(${shade},${shade + 6},${shade + 14})`;
          x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
        }
      }
      speckle(x, 256, 256, 1000, 0.02, 0.08, false);
      tex = toTex(c, 4, 4);
    } else if (name === 'lobbyFloor') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#232a33';
      x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          const alt = (i + j) % 2 === 0;
          x.fillStyle = alt ? '#313b47' : '#252e38';
          x.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
          x.strokeStyle = 'rgba(212,175,55,0.18)';
          x.lineWidth = 2;
          x.strokeRect(i * 128 + 6, j * 128 + 6, 116, 116);
        }
      }
      // Subtle marble veins
      x.strokeStyle = 'rgba(255,255,255,0.045)';
      x.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        x.beginPath();
        x.moveTo(Math.random() * 256, Math.random() * 256);
        x.bezierCurveTo(Math.random() * 256, Math.random() * 256, Math.random() * 256, Math.random() * 256, Math.random() * 256, Math.random() * 256);
        x.stroke();
      }
      speckle(x, 256, 256, 700, 0.02, 0.06, false);
      tex = toTex(c, 6, 6);
    } else if (name === 'officeFloor') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#242b33';
      x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const v = 35 + ((i + j) % 2) * 6;
          x.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
          x.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
        }
      }
      speckle(x, 256, 256, 2000, 0.03, 0.1, true);
      tex = toTex(c, 7, 6);
    } else if (name === 'ceiling') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#21262d';
      x.fillRect(0, 0, 256, 256);
      x.strokeStyle = '#15191f';
      x.lineWidth = 4;
      for (let i = 0; i <= 256; i += 64) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke();
        x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke();
      }
      speckle(x, 256, 256, 600, 0.02, 0.06, false);
      tex = toTex(c, 8, 7);
    } else if (name === 'stair') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#171d25';
      x.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        x.fillStyle = '#242c36';
        x.fillRect(0, y, 256, 27);
        x.fillStyle = 'rgba(255,255,255,0.04)';
        x.fillRect(0, y + 2, 256, 3);
        x.fillStyle = 'rgba(212,175,55,0.82)';
        x.fillRect(0, y + 25, 256, 4);
      }
      speckle(x, 256, 256, 650, 0.02, 0.08, false);
      tex = toTex(c, 1, 2);
    } else if (name === 'asphalt') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#181c21';
      x.fillRect(0, 0, 256, 256);
      speckle(x, 256, 256, 4800, 0.04, 0.16, false);
      speckle(x, 256, 256, 4800, 0.04, 0.18, true);
      tex = toTex(c, 8, 4);
    } else if (name === 'sidewalk') {
      const c = mkCanvas(256, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#38404a';
      x.fillRect(0, 0, 256, 256);
      x.strokeStyle = 'rgba(18,22,28,0.6)';
      x.lineWidth = 3;
      for (let i = 0; i <= 256; i += 64) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke();
        x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke();
      }
      speckle(x, 256, 256, 2400, 0.03, 0.1, true);
      tex = toTex(c, 10, 6);
    } else if (name === 'server') {
      const c = mkCanvas(128, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#10151c';
      x.fillRect(0, 0, 128, 256);
      for (let y = 12; y < 248; y += 16) {
        x.fillStyle = '#1b222c';
        x.fillRect(8, y, 112, 11);
        for (let k = 0; k < 6; k++) {
          const r = Math.random();
          x.fillStyle = r > 0.72 ? '#38bdf8' : (r > 0.45 ? '#d4af37' : '#26313f');
          x.fillRect(14 + k * 14, y + 3, 6, 4);
        }
      }
      tex = toTex(c, 1, 1);
    } else if (name === 'wood') {
      const c = mkCanvas(256, 128);
      const x = c.getContext('2d');
      x.fillStyle = '#4e3726';
      x.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 128; y += 3) {
        x.fillStyle = `rgba(20,10,5,${Math.random() * 0.18})`;
        x.fillRect(0, y, 256, 2);
      }
      tex = toTex(c, 1, 1);
    } else if (name === 'helipad') {
      const c = mkCanvas(512, 512);
      const x = c.getContext('2d');
      x.fillStyle = '#1f252d';
      x.fillRect(0, 0, 512, 512);
      speckle(x, 512, 512, 3200, 0.02, 0.09, true);
      x.strokeStyle = '#d4af37';
      x.lineWidth = 22;
      x.beginPath(); x.arc(256, 256, 200, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = 'rgba(229,235,242,0.22)';
      x.lineWidth = 6;
      x.strokeRect(24, 24, 464, 464);
      x.fillStyle = '#e5ebf2';
      x.fillRect(166, 136, 38, 240);
      x.fillRect(308, 136, 38, 240);
      x.fillRect(166, 236, 180, 40);
      tex = toTex(c, 1, 1);
    } else if (name === 'cityWindow') {
      const c = mkCanvas(128, 256);
      const x = c.getContext('2d');
      x.fillStyle = '#0d1218';
      x.fillRect(0, 0, 128, 256);
      for (let r = 0; r < 16; r++) {
        for (let col = 0; col < 6; col++) {
          if (Math.random() > 0.6) {
            x.fillStyle = Math.random() > 0.42 ? 'rgba(226,196,130,0.48)' : 'rgba(130,175,220,0.36)';
            x.fillRect(8 + col * 19, 8 + r * 15, 11, 8);
          }
        }
      }
      tex = toTex(c, 1, 2);
    }

    cache[name] = tex;
    return tex;
  }

  function makeSignTexture(topText, botText, accent = '#d4af37') {
    const c = mkCanvas(512, 128);
    const x = c.getContext('2d');
    x.fillStyle = '#0c1117';
    x.fillRect(0, 0, 512, 128);
    x.strokeStyle = accent;
    x.lineWidth = 4;
    x.strokeRect(6, 6, 500, 116);
    x.fillStyle = accent;
    x.font = 'bold 54px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(topText, 256, botText ? 48 : 66);
    if (botText) {
      x.fillStyle = '#dce4ec';
      x.font = 'bold 24px "Segoe UI", Arial, sans-serif';
      x.fillText(botText, 256, 94);
    }
    const t = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  return { get, makeSignTexture };
})();
