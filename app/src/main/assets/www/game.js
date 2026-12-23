/* 50-FLOOR TACTICAL BREACH — Main Engine, Player Controller, ADS, Radar, Controls & Save */
(function () {
  'use strict';

  const SAVE_KEY = 'breach50_save_v1';
  const SET_KEY = 'breach50_settings_v1';

  const defaultSettings = {
    quality: 'medium',
    controls: 'auto',
    mouseSens: 1.0,
    touchSens: 1.2,
    adsSens: 0.58,
    btnSize: 1.0,
    volume: 0.75,
    fov: 70,
    exposure: 1.22,
    crosshairColor: '#d4af37',
    rain: true,
    dynLights: true,
    sway: true,
    showFps: false,
    invertY: false,
    autoAim: false,
    haptics: true
  };
  let settings = loadSettings();
  let fpsAccum = 0, fpsFrames = 0;

  let renderer, scene, camera, hemiLight, dirLight, innerLight;
  let radarCanvas = null, radarCtx = null;
  let state = 'menu';
  let missionActive = false;
  let lastTime = 0;
  let elapsed = 0;
  let hitmarkerTimer = 0;
  let damageFlash = 0;
  let dmgDirTimer = 0;
  let dmgDirAngle = 0;
  let bannerTimer = 0;
  let killToastTimer = 0;
  let bloom = 0;
  let stepAccum = 0;
  let viewBobPhase = 0;
  let prevFloor = 0;
  let lastSaveFloor = 0;
  let nearbyInteract = null;
  let autoAimLocked = false;
  let camRoll = 0;
  let landDip = 0;
  let shakeAmt = 0;
  let prevLookYaw = 0;
  let prevLookPitch = 0;
  let currentStats = { startTime: 0, elapsedSec: 0, kills: 0, headshots: 0, shots: 0, hits: 0 };

  const player = {
    pos: new THREE.Vector3(0, -0.42, 32.0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    pitch: 0.06,
    eyeH: 1.68,
    grounded: true,
    crouching: false,
    sprinting: false,
    ads: false,
    hp: 100,
    maxHp: 100,
    floor: 0,
    inBuilding: false,
    speed: 0,
    surface: 'concrete',
    recoilPitchBuf: 0,
    recoilYawBuf: 0
  };

  const keys = {};
  let firingMouse = false;
  let firingTouch = false;
  let adsMouse = false;
  let adsTouch = false;
  let touchMove = { x: 0, y: 0 };
  let touchSprintToggle = false;
  let touchCrouchToggle = false;
  let pointerLocked = false;
  let draggingLook = false;
  let lastMouseX = 0, lastMouseY = 0;
  let joyPointerId = null, joyCenter = { x: 0, y: 0 }, joyMaxR = 52;
  let lookPointerId = null, lookLast = { x: 0, y: 0 };
  let hasTouchDevice = false;

  const $ = (id) => document.getElementById(id);

  function haptic(ms) {
    if (!settings.haptics || !navigator.vibrate) return;
    try { navigator.vibrate(ms); } catch (e) {}
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SET_KEY);
      return raw ? Object.assign({}, defaultSettings, JSON.parse(raw)) : Object.assign({}, defaultSettings);
    } catch (e) { return Object.assign({}, defaultSettings); }
  }
  function syncCloudSettings() {
    try {
      if (window.AndroidCloud && window.AndroidCloud.saveSettings) {
        const cloudSubset = {
          quality: settings.quality,
          controls: settings.controls,
          mouseSens: settings.mouseSens,
          touchSens: settings.touchSens,
          btnSize: settings.btnSize,
          volume: settings.volume,
          autoAim: settings.autoAim,
          haptics: settings.haptics
        };
        window.AndroidCloud.saveSettings(JSON.stringify(cloudSubset));
      }
    } catch (e) {}
  }
  function saveSettings() {
    try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) {}
    syncCloudSettings();
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function writeSave() {
    try {
      const payload = JSON.stringify({
        floor: Math.max(1, player.floor),
        x: player.pos.x, y: player.pos.y, z: player.pos.z,
        yaw: player.yaw, hp: player.hp,
        inBuilding: player.inBuilding, missionActive,
        weapons: window.BreachWeapons.serializeState(),
        stats: currentStats
      });
      localStorage.setItem(SAVE_KEY, payload);
      refreshContinueButton();
      if (window.AndroidCloud && window.AndroidCloud.saveProgress) {
        window.AndroidCloud.saveProgress(payload);
      }
    } catch (e) {}
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    try {
      if (window.AndroidCloud && window.AndroidCloud.clearProgress) {
        window.AndroidCloud.clearProgress();
      }
    } catch (e) {}
    refreshContinueButton();
  }
  function logCloudRun(outcome) {
    try {
      if (!window.AndroidCloud || !window.AndroidCloud.logRun) return;
      const squadAlive = window.BreachAI.getAliveTeammateCount();
      window.AndroidCloud.logRun(JSON.stringify({
        floorReached: Math.max(0, Math.min(50, player.floor)),
        kills: currentStats.kills,
        headshots: currentStats.headshots,
        shots: currentStats.shots,
        hits: currentStats.hits,
        elapsedSec: currentStats.elapsedSec,
        squadAlive,
        outcome
      }));
    } catch (e) {}
  }
  function applyCloudMeta(metaJson) {
    if (!metaJson) return;
    try {
      const meta = typeof metaJson === 'string' ? JSON.parse(metaJson) : metaJson;
      const panel = $('cloud-panel');
      const note = $('cloud-offline-note');
      const signOutBtn = $('btn-cloud-signout');
      if (panel) panel.style.display = 'flex';
      if (note) note.style.display = 'none';
      if (signOutBtn) signOutBtn.style.display = 'flex';
      if ($('cloud-email')) $('cloud-email').textContent = meta.email || 'GOOGLE ACCOUNT';
      if ($('cloud-status')) {
        const st = meta.status || 'SYNCED';
        $('cloud-status').textContent = st;
        $('cloud-status').style.color = st === 'SYNCED' ? 'var(--ok)' : (st.includes('FAIL') ? 'var(--danger)' : 'var(--gold)');
      }
      if ($('cloud-latency')) {
        const ms = Number(meta.latencyMs || 0);
        $('cloud-latency').textContent = ms > 0 ? `${ms} ms` : '— ms';
        $('cloud-latency').style.color = ms > 0 && ms < 180 ? 'var(--ok)' : (ms < 500 ? 'var(--gold)' : 'var(--danger)');
      }
      if ($('cloud-best')) $('cloud-best').textContent = meta.bestFloor === 50 ? 'ROOF' : `F${String(meta.bestFloor || 0).padStart(2, '0')}`;
      if ($('cloud-wins')) $('cloud-wins').textContent = String(meta.victories || 0);
      if ($('cloud-runs')) $('cloud-runs').textContent = String(meta.totalRuns || 0);
      if ($('cloud-kills')) $('cloud-kills').textContent = String(meta.totalKills || 0);

      const listEl = $('cloud-run-history');
      if (listEl && Array.isArray(meta.recentRuns)) {
        if (meta.recentRuns.length === 0) {
          listEl.innerHTML = '<div style="font-size:10px;color:var(--muted);padding:6px 0;">No mission runs recorded yet.</div>';
        } else {
          listEl.innerHTML = meta.recentRuns.slice(0, 12).map((r) => {
            const win = r.outcome === 'victory';
            const flLbl = r.floorReached === 50 ? 'ROOF' : `FLOOR ${String(r.floorReached || 0).padStart(2, '0')}`;
            const sec = Math.floor(r.elapsedSec || 0);
            const tLbl = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
            return `<div class="run-item ${win ? 'win' : ''}">
              <div class="run-item-left">
                <div class="run-item-title">${flLbl} &bull; ${r.kills || 0} KILLS</div>
                <div class="run-item-sub">ACC ${r.accuracy || 0}% &bull; HS ${r.headshots || 0} &bull; ${tLbl}</div>
              </div>
              <span class="run-item-badge">${win ? 'VICTORY' : 'KIA'}</span>
            </div>`;
          }).join('');
        }
      }
    } catch (e) {}
  }
  window.onCloudMetaUpdated = applyCloudMeta;
  window.onCloudDataLoaded = function (saveJson, settingsJson, metaJson) {
    try {
      if (saveJson) localStorage.setItem(SAVE_KEY, saveJson);
      else localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
    try {
      if (settingsJson) {
        const merged = Object.assign({}, settings, JSON.parse(settingsJson));
        localStorage.setItem(SET_KEY, JSON.stringify(merged));
        settings = merged;
        applyQuality();
      }
    } catch (e) {}
    refreshContinueButton();
    applyCloudMeta(metaJson);
  };

  function showBanner(msg, dur = 2.8) {
    const el = $('hud-banner');
    el.textContent = msg;
    el.classList.add('show');
    bannerTimer = dur;
  }

  function showKillToast(msg) {
    const el = $('kill-toast');
    el.textContent = msg;
    el.classList.add('show');
    killToastTimer = 1.15;
  }

  function updateLoading(pct, text) {
    $('loader-fill').style.width = `${pct}%`;
    $('loading-text').textContent = text;
  }

  function initThree() {
    const canvas = $('game-canvas');
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: settings.quality !== 'low',
        powerPreference: 'high-performance'
      });
      if (THREE.ACESFilmicToneMapping !== undefined) {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.22;
      }
      if (THREE.sRGBEncoding !== undefined) {
        renderer.outputEncoding = THREE.sRGBEncoding;
      }
    } catch (e) {
      $('loading-screen').style.display = 'none';
      $('error-screen').style.display = 'flex';
      return false;
    }

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      showBanner('WEBGL CONTEXT LOST — RESTORING', 3.0);
    }, false);
    canvas.addEventListener('webglcontextrestored', () => { applyQuality(); }, false);

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f1622');
    scene.fog = new THREE.FogExp2('#101927', 0.0074);

    // Real-time twilight-sunset PBR environment reflections for glass, steel, brass, armor & wet puddles
    try {
      if (THREE.PMREMGenerator && window.BreachTextures && window.BreachTextures.makeEnvTexture) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envTex = window.BreachTextures.makeEnvTexture();
        scene.environment = pmrem.fromEquirectangular(envTex).texture;
        envTex.dispose();
        pmrem.dispose();
      }
    } catch (e) {}

    camera = new THREE.PerspectiveCamera(settings.fov || 70, window.innerWidth / window.innerHeight, 0.12, 320);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    hemiLight = new THREE.HemisphereLight(0x8faed4, 0x252a32, 0.94);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xffe0b2, 0.96);
    dirLight.position.set(28, 72, 48);
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 160;
    dirLight.shadow.camera.left = -28;
    dirLight.shadow.camera.right = 28;
    dirLight.shadow.camera.top = 28;
    dirLight.shadow.camera.bottom = -28;
    scene.add(dirLight);

    innerLight = new THREE.PointLight(0xfff0d6, 0.78, 25);
    innerLight.position.set(0, 2.2, 0);
    scene.add(innerLight);

    radarCanvas = $('radar-canvas');
    radarCtx = radarCanvas.getContext('2d');

    applyQuality();
    window.addEventListener('resize', onResize);
    return true;
  }

  function applyQuality() {
    if (!renderer) return;
    const dpr = window.devicePixelRatio || 1;
    if (settings.quality === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 0.9));
      renderer.shadowMap.enabled = false;
      dirLight.castShadow = false;
      scene.fog.density = 0.01;
    } else if (settings.quality === 'medium') {
      renderer.setPixelRatio(Math.min(dpr, 1.35));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      dirLight.castShadow = true;
      scene.fog.density = 0.0078;
    } else {
      renderer.setPixelRatio(Math.min(dpr, 2.0));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      dirLight.castShadow = true;
      scene.fog.density = 0.0064;
    }
    renderer.toneMappingExposure = settings.exposure || 1.22;
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (camera) {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.fov = settings.fov || 70;
      camera.updateProjectionMatrix();
    }
    if (window.BreachWeapons && window.BreachWeapons.setCameraPrefs) {
      window.BreachWeapons.setCameraPrefs(settings.fov || 70, settings.sway !== false, settings.dynLights !== false);
    }
    if (window.BreachWorld && window.BreachWorld.setEffectsEnabled) {
      window.BreachWorld.setEffectsEnabled(settings.rain !== false, settings.dynLights !== false);
    }
    // Crosshair accent color
    const chCol = settings.crosshairColor || '#d4af37';
    const chDot = document.querySelector('.ch-dot');
    if (chDot) chDot.style.background = chCol;
    ['ch-t', 'ch-b', 'ch-l', 'ch-r'].forEach((id) => {
      const el = $(id);
      if (el) el.style.background = chCol === '#f1f5f9' ? 'rgba(241,245,249,0.95)' : chCol;
    });
    if ($('hud-fps-chip')) $('hud-fps-chip').style.display = settings.showFps ? 'flex' : 'none';
    document.documentElement.style.setProperty('--btn-scale', String(settings.btnSize));
    window.BreachAudio.setVolume(settings.volume);
    applyControlLayout();
  }

  function applyControlLayout() {
    const showTouch = settings.controls === 'touch' || (settings.controls === 'auto' && hasTouchDevice);
    document.body.classList.toggle('touch-mode', showTouch);
    $('touch-controls').classList.toggle('show', showTouch && state === 'playing');
    $('btn-aimassist').classList.toggle('toggled', settings.autoAim);
    $('hud-aim-chip').style.display = settings.autoAim ? 'flex' : 'none';
  }

  function onResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function resetPlayerToExterior() {
    const W = window.BreachWorld;
    player.pos.set(0, W.STREET_Y + 0.18, 32.0);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = 0.08;
    player.eyeH = 1.68;
    player.grounded = true;
    player.crouching = false;
    player.sprinting = false;
    player.ads = false;
    adsMouse = false; adsTouch = false;
    $('btn-ads').classList.remove('toggled');
    player.hp = 100;
    player.floor = 0;
    player.inBuilding = false;
    player.recoilPitchBuf = 0;
    player.recoilYawBuf = 0;
    missionActive = false;
    prevFloor = 0;
    lastSaveFloor = 0;
    currentStats = { startTime: performance.now(), elapsedSec: 0, kills: 0, headshots: 0, shots: 0, hits: 0 };
    W.resetMainEntrance();
    W.clearSmoke();
    W.streamFloorsAround(1);
    window.BreachWeapons.reset();
    window.BreachAI.reset();
  }

  function startNewMission() {
    window.BreachAudio.init();
    resetPlayerToExterior();
    state = 'playing';
    hideAllMenus();
    $('hud').classList.add('active');
    applyControlLayout();
    showBanner('APPROACH MAIN ENTRANCE & PRESS [E] TO BREACH', 4.0);
    updateHUD();
    requestLockIfDesktop();
  }

  function continueMission() {
    const sv = loadSave();
    if (!sv) { startNewMission(); return; }
    window.BreachAudio.init();
    const W = window.BreachWorld;
    W.resetMainEntrance();
    W.clearSmoke();
    W.openMainEntrance();
    W.streamFloorsAround(sv.floor || 1);
    window.BreachAI.reset();
    player.floor = sv.floor || 1;
    player.inBuilding = !!sv.inBuilding;
    missionActive = sv.missionActive !== false;
    player.pos.set(sv.x || 0, W.floorBaseY(player.floor), sv.z || 8);
    player.yaw = sv.yaw || 0;
    player.pitch = 0;
    player.vel.set(0, 0, 0);
    player.hp = Math.max(35, sv.hp || 100);
    prevFloor = player.floor;
    lastSaveFloor = player.floor;
    currentStats = sv.stats || { startTime: performance.now(), elapsedSec: 0, kills: 0, headshots: 0, shots: 0, hits: 0 };
    window.BreachWeapons.restoreState(sv.weapons);
    window.BreachAI.positionSquadAt(player.pos.x, player.pos.y, Math.min(W.HALF_D - 1.5, player.pos.z + 2.2), player.floor);
    if (player.floor >= 1) window.BreachAI.spawnFloorEnemies(player.floor);

    state = 'playing';
    hideAllMenus();
    $('hud').classList.add('active');
    applyControlLayout();
    showBanner(`RESUMED FLOOR ${String(player.floor).padStart(2, '0')} — ${W.getFloorName(player.floor)}`, 3.2);
    updateHUD();
    requestLockIfDesktop();
  }

  function retryCurrentFloor() {
    const f = Math.max(1, player.floor);
    const W = window.BreachWorld;
    window.BreachAudio.init();
    W.clearSmoke();
    W.streamFloorsAround(f);
    window.BreachAI.clearFloorEnemies(f);
    window.BreachAI.spawnFloorEnemies(f);
    const baseY = W.floorBaseY(f);
    player.pos.set(f === 1 ? 0 : 2.4, baseY, f === 1 ? 10.5 : -4.2);
    player.yaw = f === 1 ? 0 : Math.PI;
    player.pitch = 0;
    player.vel.set(0, 0, 0);
    player.hp = 100;
    player.floor = f;
    player.inBuilding = true;
    missionActive = true;
    W.openMainEntrance();
    window.BreachWeapons.resupply();
    window.BreachAI.positionSquadAt(player.pos.x, baseY, player.pos.z + 1.8, f);
    state = 'playing';
    hideAllMenus();
    $('hud').classList.add('active');
    applyControlLayout();
    showBanner(`RETRYING FLOOR ${String(f).padStart(2, '0')}`, 2.6);
    requestLockIfDesktop();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    firingMouse = false; firingTouch = false; adsMouse = false;
    exitPointerLock();
    writeSave();
    $('pause-floor-info').textContent = player.floor === 0
      ? 'EXTERIOR PLAZA // PAUSED'
      : `FLOOR ${String(player.floor).padStart(2, '0')} • ${window.BreachWorld.getFloorName(player.floor)} // PAUSED`;
    $('menu-pause').classList.add('show');
    $('touch-controls').classList.remove('show');
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    hideAllMenus();
    applyControlLayout();
    requestLockIfDesktop();
  }

  function showMainMenu() {
    state = 'menu';
    firingMouse = false; firingTouch = false; adsMouse = false; adsTouch = false;
    exitPointerLock();
    hideAllMenus();
    $('hud').classList.remove('active');
    $('touch-controls').classList.remove('show');
    $('menu-main').classList.add('show');
    refreshContinueButton();
  }

  function hideAllMenus() {
    ['menu-main', 'menu-settings', 'menu-pause', 'menu-dead', 'menu-victory'].forEach((id) => $(id).classList.remove('show'));
  }

  function refreshContinueButton() {
    const sv = loadSave();
    const btn = $('btn-continue');
    if (sv && sv.floor) {
      btn.disabled = false;
      $('continue-sub').textContent = `FLOOR ${String(sv.floor).padStart(2, '0')}`;
    } else {
      btn.disabled = true;
      $('continue-sub').textContent = 'NO SAVE';
    }
  }

  function requestLockIfDesktop() {
    const isTouch = settings.controls === 'touch' || (settings.controls === 'auto' && hasTouchDevice);
    if (isTouch) return;
    try {
      const c = $('game-canvas');
      if (c.requestPointerLock) c.requestPointerLock();
    } catch (e) {}
  }
  function exitPointerLock() {
    try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
  }

  function onPlayerDamaged(amount, srcPos) {
    if (state !== 'playing') return;
    player.hp = Math.max(0, player.hp - amount);
    damageFlash = Math.min(1, damageFlash + 0.65);
    window.BreachAudio.playDamage();
    haptic(45);

    if (srcPos) {
      const dx = srcPos.x - player.pos.x;
      const dz = srcPos.z - player.pos.z;
      const worldAng = Math.atan2(-dx, -dz);
      dmgDirAngle = -(worldAng - player.yaw);
      dmgDirTimer = 0.72;
    }

    if (player.hp <= 0) {
      state = 'dead';
      firingMouse = false; firingTouch = false;
      exitPointerLock();
      $('touch-controls').classList.remove('show');
      logCloudRun('failed');
      renderStats('dead-stats');
      $('menu-dead').classList.add('show');
    }
  }

  function onFloorCleared(f) {
    if (state !== 'playing') return;
    player.hp = Math.min(player.maxHp, player.hp + 15);
    window.BreachAudio.playRadioChirp('clear');
    const nextMsg = f === window.BreachWorld.MAX_FLOOR
      ? 'ROOFTOP SECURED — REACH EXTRACTION HELIPAD'
      : `FLOOR ${String(f).padStart(2, '0')} CLEARED (+15 HP) — ASCEND STAIRS ▲`;
    showBanner(nextMsg, 3.2);
  }

  function triggerVictory() {
    if (state === 'victory') return;
    state = 'victory';
    firingMouse = false; firingTouch = false;
    exitPointerLock();
    window.BreachAudio.playVictory();
    clearSave();
    logCloudRun('victory');
    $('touch-controls').classList.remove('show');
    renderStats('victory-stats');
    $('menu-victory').classList.add('show');
  }

  function renderStats(targetId) {
    const acc = currentStats.shots > 0 ? Math.round((currentStats.hits / currentStats.shots) * 100) : 0;
    const mins = Math.floor(currentStats.elapsedSec / 60);
    const secs = Math.floor(currentStats.elapsedSec % 60);
    const squadAlive = window.BreachAI.getAliveTeammateCount();
    $(targetId).innerHTML = `
      <div class="stat-box"><div class="stat-k">Floor Reached</div><div class="stat-v">${player.floor === 50 ? 'ROOF' : `F${String(player.floor).padStart(2, '0')}`}</div></div>
      <div class="stat-box"><div class="stat-k">Hostiles Down</div><div class="stat-v">${currentStats.kills}</div></div>
      <div class="stat-box"><div class="stat-k">Accuracy</div><div class="stat-v">${acc}%</div></div>
      <div class="stat-box"><div class="stat-k">Headshots</div><div class="stat-v">${currentStats.headshots}</div></div>
      <div class="stat-box"><div class="stat-k">Squad Alive</div><div class="stat-v">${squadAlive} / 3</div></div>
      <div class="stat-box"><div class="stat-k">Mission Time</div><div class="stat-v">${mins}:${String(secs).padStart(2, '0')}</div></div>
    `;
  }

  function handleInteract() {
    if (state !== 'playing' || !nearbyInteract) return;
    const W = window.BreachWorld;
    if (nearbyInteract.type === 'entrance') {
      W.openMainEntrance();
      missionActive = true;
      showBanner('BREACH INITIATED — ADVANCE TO FLOOR 50 ROOF', 3.4);
      haptic(60);
      writeSave();
    } else if (nearbyInteract.type === 'door') {
      W.toggleDoor(nearbyInteract.obj);
    } else if (nearbyInteract.type === 'supply') {
      nearbyInteract.obj.used = true;
      nearbyInteract.obj.mesh.visible = false;
      player.hp = Math.min(player.maxHp, player.hp + 45);
      window.BreachWeapons.resupply();
      window.BreachAudio.playPickup();
      haptic(35);
      showBanner('RESUPPLIED: +AMMO  +MEDKIT  +GRENADES', 2.4);
    } else if (nearbyInteract.type === 'extract') {
      const roofHostiles = window.BreachAI.countAliveOnFloor(W.MAX_FLOOR);
      if (roofHostiles > 0) showBanner(`CLEAR ${roofHostiles} ROOFTOP HOSTILES BEFORE EXTRACTION`, 2.8);
      else triggerVictory();
    }
  }

  function throwOrd(type) {
    if (state !== 'playing') return;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    if (window.BreachWeapons.throwGrenade(type, camera.position, dir, player.floor)) {
      haptic(28);
      showKillToast(type === 'frag' ? 'FRAG OUT' : 'SMOKE OUT');
    }
  }

  function applySmartAutoAim(dt) {
    autoAimLocked = false;
    if (!settings.autoAim || !player.inBuilding || player.floor < 1) return;
    const W = window.BreachWorld;
    const list = window.BreachAI.getEnemiesOnFloor(player.floor);
    if (list.length === 0) return;

    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    const maxCos = Math.cos(14 * Math.PI / 180);
    let bestEnemy = null, bestDot = maxCos;

    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const tx = e.pos.x - camera.position.x;
      const ty = (e.pos.y + 1.32) - camera.position.y;
      const tz = e.pos.z - camera.position.z;
      const dist = Math.hypot(tx, ty, tz);
      if (dist > 34 || dist < 0.8) continue;
      const dot = (tx * camDir.x + ty * camDir.y + tz * camDir.z) / dist;
      if (dot > bestDot && W.hasLineOfSight(camera.position.x, camera.position.y, camera.position.z, e.pos.x, e.pos.y + 1.3, e.pos.z, true)) {
        bestDot = dot;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      autoAimLocked = true;
      const dx = bestEnemy.pos.x - camera.position.x;
      const dy = (bestEnemy.pos.y + 1.3) - camera.position.y;
      const dz = bestEnemy.pos.z - camera.position.z;
      const targetYaw = Math.atan2(-dx, -dz);
      const targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
      let dYaw = targetYaw - player.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const strength = Math.min(1, dt * 6.5);
      player.yaw += dYaw * strength;
      player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch + (targetPitch - player.pitch) * strength));
    }
  }

  function updatePlayer(dt) {
    const W = window.BreachWorld;

    let moveFwd = 0, moveRight = 0;
    if (keys['KeyW'] || keys['ArrowUp']) moveFwd += 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveFwd -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveRight += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveRight -= 1;
    moveRight += touchMove.x;
    moveFwd -= touchMove.y;

    const mag = Math.hypot(moveFwd, moveRight);
    if (mag > 1) { moveFwd /= mag; moveRight /= mag; }

    player.ads = (adsMouse || adsTouch);
    player.crouching = !!(keys['ControlLeft'] || keys['ControlRight'] || keys['KeyC'] || touchCrouchToggle);
    const wantsSprint = !!(keys['ShiftLeft'] || keys['ShiftRight'] || touchSprintToggle);
    const tacticalWalk = !!(keys['AltLeft'] || keys['KeyV'] || player.ads);
    player.sprinting = wantsSprint && !player.crouching && !player.ads && moveFwd > 0.2;

    let targetSpeed = 2.5;
    if (player.crouching) targetSpeed = 1.2;
    else if (player.sprinting) targetSpeed = 5.5;
    else if (tacticalWalk) targetSpeed = 1.5;

    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    const wishX = (-sinY * moveFwd + cosY * moveRight) * targetSpeed;
    const wishZ = (-cosY * moveFwd - sinY * moveRight) * targetSpeed;

    const accel = player.grounded ? (mag > 0.05 ? 11.0 : 12.5) : 3.2;
    const blend = Math.min(1, dt * accel);
    player.vel.x += (wishX - player.vel.x) * blend;
    player.vel.z += (wishZ - player.vel.z) * blend;

    if (keys['Space'] && player.grounded && !player.crouching) {
      player.vel.y = 6.8;
      player.grounded = false;
      window.BreachAudio.playJump();
    }

    player.vel.y -= 19.5 * dt;

    player.pos.x += player.vel.x * dt;
    player.pos.z += player.vel.z * dt;
    const cols = W.getAllColliders(player.pos.y);
    W.resolveCircleAABB(player.pos, 0.36, player.crouching ? 1.15 : 1.78, cols);

    const wasGrounded = player.grounded;
    player.pos.y += player.vel.y * dt;
    const surf = W.sampleFloorY(player.pos.x, player.pos.z, player.pos.y);
    player.surface = surf.surface;

    if (player.pos.y <= surf.y + 0.03) {
      if (!wasGrounded && player.vel.y < -3.5) {
        window.BreachAudio.playLand();
        landDip = Math.min(0.14, Math.abs(player.vel.y) * 0.015);
      }
      player.pos.y = surf.y;
      player.vel.y = 0;
      player.grounded = true;
    } else if (wasGrounded && player.pos.y - surf.y < 0.42 && player.vel.y <= 0.1) {
      player.pos.y = surf.y;
      player.vel.y = 0;
      player.grounded = true;
    } else {
      player.grounded = false;
    }

    const targetEye = player.crouching ? 1.08 : 1.68;
    player.eyeH += (targetEye - player.eyeH) * Math.min(1, dt * 11);
    landDip *= Math.max(0, 1 - dt * 12);
    shakeAmt *= Math.max(0, 1 - dt * 6.5);

    player.speed = Math.hypot(player.vel.x, player.vel.z);
    let bobY = 0;
    if (player.grounded && player.speed > 0.35) {
      const freq = player.sprinting ? 11.2 : (player.crouching ? 5.2 : 7.6);
      viewBobPhase += dt * freq;
      bobY = Math.sin(viewBobPhase) * (player.sprinting ? 0.05 : 0.025) * (player.ads ? 0.24 : 1);
      stepAccum += dt * player.speed;
      if (stepAccum >= (player.sprinting ? 2.25 : 1.65)) {
        stepAccum = 0;
        window.BreachAudio.playFootstep(player.surface, Math.min(1, player.speed / 5.5));
      }
    }

    // Subtle cinematic strafe roll tilt
    const targetRoll = -moveRight * (player.ads ? 0.008 : 0.022);
    camRoll += (targetRoll - camRoll) * Math.min(1, dt * 9);

    player.pitch += player.recoilPitchBuf * Math.min(1, dt * 18);
    player.yaw += player.recoilYawBuf * Math.min(1, dt * 18);
    player.recoilPitchBuf *= Math.max(0, 1 - dt * 16);
    player.recoilYawBuf *= Math.max(0, 1 - dt * 16);
    player.pitch = Math.max(-1.38, Math.min(1.38, player.pitch));

    const sx = shakeAmt > 0.002 ? (Math.random() - 0.5) * shakeAmt : 0;
    const sy = shakeAmt > 0.002 ? (Math.random() - 0.5) * shakeAmt : 0;
    camera.position.set(player.pos.x + sx, player.pos.y + player.eyeH + bobY - landDip + sy, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, camRoll, 'YXZ');
    innerLight.position.set(player.pos.x, player.pos.y + 2.8, player.pos.z);

    player.inBuilding = Math.abs(player.pos.x) <= W.HALF_W && player.pos.z <= W.HALF_D - 0.1;
    player.floor = W.detectFloor(player.pos.y, player.pos.z);

    if (player.inBuilding && !missionActive && W.isMainDoorOpen()) missionActive = true;

    if (player.floor !== prevFloor) {
      prevFloor = player.floor;
      const f = Math.max(1, player.floor);
      W.streamFloorsAround(f);
      if (player.floor >= 1) {
        window.BreachAI.reviveDownedOnNewFloor();
        window.BreachAI.spawnFloorEnemies(player.floor);
        const lbl = player.floor === W.MAX_FLOOR ? 'ROOF — SECURE EXTRACTION HELIPAD' : `FLOOR ${String(player.floor).padStart(2, '0')} — ${W.getFloorName(player.floor)}`;
        showBanner(lbl, 2.8);
        window.BreachAudio.playRadioChirp('info');
        if (player.floor > lastSaveFloor) {
          lastSaveFloor = player.floor;
          writeSave();
        }
      }
      window.BreachAudio.setEnvironment(player.inBuilding && player.floor < W.MAX_FLOOR, player.floor / W.MAX_FLOOR);
    }

    if (player.floor === W.MAX_FLOOR && Math.hypot(player.pos.x, player.pos.z - 5.2) < 4.4) {
      if (window.BreachAI.countAliveOnFloor(W.MAX_FLOOR) === 0) triggerVictory();
    }

    const isRoof = player.floor === W.MAX_FLOOR;
    const theme = W.getFloorTheme ? W.getFloorTheme(player.floor) : null;
    const lightBlend = Math.min(1, dt * 4.5);
    if (theme) {
      hemiLight.color.lerp(new THREE.Color(theme.hemiSky), lightBlend);
      hemiLight.groundColor.lerp(new THREE.Color(theme.hemiGnd), lightBlend);
      innerLight.color.lerp(new THREE.Color(theme.innerCol), lightBlend);
      innerLight.intensity += (theme.innerInt - innerLight.intensity) * lightBlend;
    } else {
      const tInt = player.inBuilding && !isRoof ? 0.92 : 0.28;
      innerLight.intensity += (tInt - innerLight.intensity) * lightBlend;
    }
    const targetHemi = player.inBuilding && !isRoof ? 0.96 : 1.08;
    hemiLight.intensity += (targetHemi - hemiLight.intensity) * lightBlend;
  }

  function drawRadar() {
    if (!radarCtx) return;
    const W = window.BreachWorld;
    const size = 128, cx = 64, cy = 64, scale = 3.2; // pixels per meter
    const ctx = radarCtx;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.clip();

    // Subtle radar grid rings
    ctx.strokeStyle = 'rgba(212,175,55,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.stroke();

    // Rotate relative to player yaw so UP is always forward!
    ctx.translate(cx, cy);
    ctx.rotate(player.yaw);

    const f = Math.max(1, player.floor);
    const md = W.getFloorMapData(f);
    if (md && player.inBuilding) {
      // Draw real floor walls & cover
      ctx.fillStyle = 'rgba(148,163,184,0.42)';
      md.colliders.forEach((c) => {
        if (c.active === false) return;
        const x = (c.minX - player.pos.x) * scale;
        const y = (c.minZ - player.pos.z) * scale;
        const w = (c.maxX - c.minX) * scale;
        const h = (c.maxZ - c.minZ) * scale;
        ctx.fillRect(x, y, Math.max(1.5, w), Math.max(1.5, h));
      });
      if (md.supply) {
        ctx.fillStyle = '#3fbf7f';
        ctx.fillRect((md.supply.x - player.pos.x) * scale - 3, (md.supply.z - player.pos.z) * scale - 3, 6, 6);
      }
      if (md.stairsPos) {
        ctx.fillStyle = '#f5d466';
        const sx = (md.stairsPos.x - player.pos.x) * scale;
        const sy = (md.stairsPos.z - player.pos.z) * scale;
        ctx.beginPath(); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx - 4, sy + 3); ctx.lineTo(sx + 4, sy + 3); ctx.closePath(); ctx.fill();
      }
      if (md.extractPos) {
        ctx.strokeStyle = '#f5d466';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc((md.extractPos.x - player.pos.x) * scale, (md.extractPos.z - player.pos.z) * scale, 10, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Blips (teammates & nearby/alerted hostiles)
    const blips = window.BreachAI.getRadarBlips(player.floor, player.pos.x, player.pos.z);
    blips.forEach((b) => {
      const bx = (b.x - player.pos.x) * scale;
      const by = (b.z - player.pos.z) * scale;
      ctx.fillStyle = b.kind === 'ally' ? '#4ea8de' : (b.kind === 'boss' ? '#f5d466' : '#ff453a');
      ctx.beginPath(); ctx.arc(bx, by, b.kind === 'boss' ? 4.2 : 3.1, 0, Math.PI * 2); ctx.fill();
    });

    ctx.restore();

    // Player center chevron (always pointing up)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.closePath();
    ctx.fill();
  }

  function updateWaypoint() {
    const W = window.BreachWorld;
    const wp = $('waypoint');
    let target = null;
    if (player.floor === 0) target = new THREE.Vector3(0, 1.5, 14.2);
    else if (player.floor < W.MAX_FLOOR) target = new THREE.Vector3(-2.45, W.floorBaseY(player.floor) + 1.8, W.STAIR_Z_ENTRY + 0.4);
    else target = new THREE.Vector3(0, W.ROOF_Y + 1.2, 5.2);

    const dist = Math.round(Math.hypot(target.x - player.pos.x, target.z - player.pos.z));
    if (dist < 2.2) { wp.style.display = 'none'; return; }

    const proj = target.clone().project(camera);
    const Behind = proj.z > 1;
    let sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
    let sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
    if (Behind) { sx = window.innerWidth - sx; sy = window.innerHeight - 60; }
    sx = Math.max(36, Math.min(window.innerWidth - 36, sx));
    sy = Math.max(66, Math.min(window.innerHeight - 66, sy));

    wp.style.display = 'flex';
    wp.style.left = `${sx}px`;
    wp.style.top = `${sy}px`;
    $('wp-dist').textContent = `${dist}m`;
  }

  function updateHUD() {
    const W = window.BreachWorld;
    const f = player.floor;
    $('hud-floor-num').textContent = f === 0 ? 'EXT' : (f === W.MAX_FLOOR ? 'ROOF' : `F${String(f).padStart(2, '0')}`);
    $('hud-floor-label').textContent = W.getFloorName(f);
    $('hud-floor-prog').style.width = `${Math.round((Math.max(0, f) / W.MAX_FLOOR) * 100)}%`;

    const hostileCount = f >= 1 ? window.BreachAI.countAliveOnFloor(f) : 0;
    $('hud-enemies').textContent = String(hostileCount);
    $('hud-enemies-chip').classList.toggle('alert', hostileCount > 0 && player.inBuilding);

    if (f === 0) $('hud-objective').textContent = W.isMainDoorOpen() ? 'ENTER MAIN LOBBY' : 'BREACH MAIN ENTRANCE';
    else if (f === W.MAX_FLOOR) $('hud-objective').textContent = hostileCount > 0 ? 'CLEAR ROOFTOP GUARDS' : 'REACH HELIPAD [E]';
    else $('hud-objective').textContent = hostileCount > 0 ? 'CLEAR & ASCEND STAIRS ▲' : 'ASCEND STAIRS ▲';

    const hpPct = Math.round((player.hp / player.maxHp) * 100);
    $('hud-hp-num').textContent = String(Math.round(player.hp));
    const fill = $('hud-hp-fill');
    fill.style.width = `${hpPct}%`;
    fill.classList.toggle('mid', hpPct <= 60 && hpPct > 30);
    fill.classList.toggle('low', hpPct <= 30);
    $('hud-stance').textContent = player.ads ? 'AIM' : (player.crouching ? 'CROUCH' : (player.sprinting ? 'SPRINT' : 'STAND'));

    const lowHpPulse = hpPct <= 32 ? (0.45 + Math.sin(elapsed * 7) * 0.35) * (1 - hpPct / 35) : 0;
    $('fx-lowhp').style.opacity = String(Math.max(0, lowHpPulse).toFixed(2));
    if (hpPct <= 32 && player.hp > 0) window.BreachAudio.tickHeartbeat(player.hp / player.maxHp);

    const ws = window.BreachWeapons.getState();
    $('hud-weapon-name').textContent = ws.reloading ? 'RELOADING...' : ws.def.name;
    const magEl = $('hud-ammo-mag');
    magEl.textContent = String(ws.mag);
    const isAmmoLow = ws.mag <= Math.ceil(ws.def.magSize * 0.25);
    magEl.classList.toggle('low', isAmmoLow);
    const ammoBar = $('hud-ammo-bar');
    if (ammoBar) {
      ammoBar.style.width = `${Math.max(0, Math.min(100, Math.round((ws.mag / ws.def.magSize) * 100)))}%`;
      ammoBar.classList.toggle('low', isAmmoLow);
    }
    $('hud-ammo-res').textContent = String(ws.res);
    $('hud-frag').textContent = String(ws.grenades);
    $('hud-smoke').textContent = String(ws.smokes);
    if ($('btn-frag-cnt')) $('btn-frag-cnt').textContent = String(ws.grenades);
    if ($('btn-smoke-cnt')) $('btn-smoke-cnt').textContent = String(ws.smokes);

    // Live compass bearing strip
    const chEl = $('compass-heading');
    if (chEl) {
      const deg = ((-Math.round((player.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const idx = Math.round(deg / 45) % 8;
      chEl.textContent = `${dirs[idx]} ${String(deg).padStart(3, '0')}°`;
      if ($('compass-left')) $('compass-left').textContent = dirs[(idx + 7) % 8];
      if ($('compass-right')) $('compass-right').textContent = dirs[(idx + 1) % 8];
    }

    // Reload progress ring around crosshair
    const ring = $('reload-ring');
    if (ws.reloading) {
      ring.classList.add('show');
      $('reload-arc').setAttribute('stroke-dashoffset', String(119.38 * (1 - ws.reloadProgress)));
    } else {
      ring.classList.remove('show');
    }

    const slotsHtml = ws.defs.map((d, i) => `<span class="w-slot ${i === ws.index ? 'active' : ''}">${i + 1}:${d.short}</span>`).join('');
    if ($('hud-weapon-slots').innerHTML !== slotsHtml) $('hud-weapon-slots').innerHTML = slotsHtml;

    const sq = window.BreachAI.getTeammateStatus();
    $('hud-squad').innerHTML = sq.map((t) => {
      const pct = Math.round((t.hp / t.maxHp) * 100);
      const cls = !t.alive ? 'down' : (t.state === 'ENGAGE' ? 'engage' : '');
      return `<div class="squad-row">
        <span class="squad-dot ${cls}"></span>
        <span class="squad-name">${t.name}</span>
        <div class="squad-bar"><div class="squad-bar-fill" style="width:${pct}%"></div></div>
        <span class="squad-state">${t.alive ? t.state : 'DOWN'}</span>
      </div>`;
    }).join('');

    // Dynamic crosshair bloom
    const spreadPx = Math.min(11, bloom * 10 + (player.speed > 0.6 ? player.speed * 1.15 : 0) - (player.crouching ? 2 : 0));
    const sp = Math.max(0, spreadPx);
    $('ch-t').style.transform = `translateY(${-sp}px)`;
    $('ch-b').style.transform = `translateY(${sp}px)`;
    $('ch-l').style.transform = `translateX(${-sp}px)`;
    $('ch-r').style.transform = `translateX(${sp}px)`;
    $('crosshair').classList.toggle('lock', autoAimLocked);
    $('crosshair').classList.toggle('ads', ws.ads > 0.6);

    $('fx-damage').style.opacity = String(damageFlash.toFixed(2));
    $('fx-smoke').style.opacity = W.isPlayerInSmoke(player.pos.x, player.pos.y + 1.4, player.pos.z) ? '0.92' : '0';

    nearbyInteract = W.findNearbyInteractable(player.pos.x, player.pos.y, player.pos.z);
    const pr = $('interact-prompt');
    const tb = $('btn-interact-touch');
    if (nearbyInteract) {
      $('interact-text').textContent = nearbyInteract.label;
      pr.classList.add('show');
      tb.textContent = nearbyInteract.type === 'entrance' ? 'BREACH' : (nearbyInteract.type === 'supply' ? 'LOOT' : (nearbyInteract.type === 'extract' ? 'EXTRACT' : 'DOOR'));
      tb.classList.add('show');
    } else {
      pr.classList.remove('show');
      tb.classList.remove('show');
    }

    const isTouch = settings.controls === 'touch' || (settings.controls === 'auto' && hasTouchDevice);
    $('pc-lock-badge').classList.toggle('show', !isTouch && !pointerLocked && state === 'playing');

    drawRadar();
    updateWaypoint();
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    elapsed += dt;
    if (settings.showFps) {
      fpsAccum += dt;
      fpsFrames++;
      if (fpsAccum >= 0.5) {
        const fps = Math.round(fpsFrames / fpsAccum);
        const fpsEl = $('hud-fps');
        if (fpsEl) {
          fpsEl.textContent = `${fps} FPS`;
          fpsEl.style.color = fps >= 50 ? 'var(--ok)' : (fps >= 30 ? 'var(--gold)' : 'var(--danger)');
        }
        fpsAccum = 0;
        fpsFrames = 0;
      }
    }

    if (state === 'menu') {
      const ang = Math.sin(elapsed * 0.13) * 0.48;
      camera.position.set(Math.sin(ang) * 32 + 5, 7 + Math.sin(elapsed * 0.2) * 4.5, 48 + Math.cos(ang) * 7);
      camera.lookAt(0, 22, 10);
      window.BreachWorld.update(dt, elapsed, camera.position.y);
      renderer.render(scene, camera);
      return;
    }

    if (state === 'playing') {
      currentStats.elapsedSec += dt;
      bloom = Math.max(0, bloom - dt * 3.8);
      applySmartAutoAim(dt);
      updatePlayer(dt);

      const lookDeltaX = player.yaw - prevLookYaw;
      const lookDeltaY = player.pitch - prevLookPitch;
      prevLookYaw = player.yaw;
      prevLookPitch = player.pitch;

      if (firingMouse || firingTouch) {
        const res = window.BreachWeapons.tryFire(player, (hit, killed, head) => {
          currentStats.hits += hit ? 1 : 0;
          if (killed) currentStats.kills++;
          if (head && hit) currentStats.headshots++;
          if (hit) {
            window.BreachAudio.playHit(killed, head);
            haptic(killed ? 32 : 12);
            hitmarkerTimer = killed ? 0.22 : 0.12;
            const hm = $('hitmarker');
            hm.classList.toggle('kill', killed);
            hm.style.opacity = '1';
            if (killed) showKillToast(head ? 'HEADSHOT • HOSTILE DOWN' : 'HOSTILE DOWN');
          }
        });
        if (res) {
          currentStats.shots++;
          bloom = Math.min(1.0, bloom + 0.32);
          shakeAmt = Math.min(0.14, shakeAmt + 0.018);
          player.recoilPitchBuf += res.recoilPitch;
          player.recoilYawBuf += res.recoilYaw;
          if (!window.BreachWeapons.getState().def.auto) { firingMouse = false; firingTouch = false; }
        }
      }

      window.BreachWeapons.update(dt, player, (pos, radius, maxDmg) => {
        const kills = window.BreachAI.applyExplosionDamage(pos, radius, maxDmg, player, onPlayerDamaged);
        currentStats.kills += kills;
        shakeAmt = Math.min(0.32, shakeAmt + 0.24);
        haptic(75);
        if (kills > 0) showKillToast(`${kills}x EXPLOSION KILL`);
        $('fx-flash').style.opacity = '0.72';
        setTimeout(() => ($('fx-flash').style.opacity = '0'), 90);
      }, lookDeltaX, lookDeltaY);
      window.BreachAI.update(dt, player, camera.position, onPlayerDamaged);
      window.BreachWorld.update(dt, elapsed, camera.position.y);

      if (hitmarkerTimer > 0) {
        hitmarkerTimer -= dt;
        if (hitmarkerTimer <= 0) $('hitmarker').style.opacity = '0';
      }
      if (damageFlash > 0) damageFlash = Math.max(0, damageFlash - dt * 1.9);
      if (dmgDirTimer > 0) {
        dmgDirTimer -= dt;
        const dd = $('dmg-dir');
        dd.style.opacity = String(Math.min(1, dmgDirTimer * 2));
        dd.style.transform = `translate(-50%, -50%) rotate(${dmgDirAngle}rad)`;
      } else $('dmg-dir').style.opacity = '0';
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) $('hud-banner').classList.remove('show');
      }
      if (killToastTimer > 0) {
        killToastTimer -= dt;
        if (killToastTimer <= 0) $('kill-toast').classList.remove('show');
      }

      updateHUD();
    }

    renderer.render(scene, camera);
  }

  function bindInputs() {
    window.addEventListener('touchstart', () => {
      if (!hasTouchDevice) { hasTouchDevice = true; applyControlLayout(); }
    }, { passive: true, once: true });

    const closeSettings = () => {
      settings.quality = $('set-quality').value;
      settings.controls = $('set-controls').value;
      settings.mouseSens = parseFloat($('set-msens').value);
      settings.touchSens = parseFloat($('set-tsens').value);
      settings.adsSens = parseFloat($('set-adssens').value);
      settings.btnSize = parseFloat($('set-btnsize').value);
      settings.volume = parseFloat($('set-vol').value);
      settings.fov = parseInt($('set-fov').value, 10);
      settings.exposure = parseFloat($('set-exposure').value);
      settings.crosshairColor = $('set-crosshair').value;
      saveSettings();
      applyQuality();
      $('menu-settings').classList.remove('show');
    };

    const syncToggleUi = (id, on) => {
      const el = $(id);
      if (!el) return;
      el.textContent = on ? 'ON' : 'OFF';
      el.classList.toggle('on', !!on);
    };

    const openSettings = () => {
      $('set-quality').value = settings.quality;
      $('set-controls').value = settings.controls;
      $('set-msens').value = String(settings.mouseSens);
      $('val-msens').textContent = settings.mouseSens.toFixed(1);
      $('set-tsens').value = String(settings.touchSens);
      $('val-tsens').textContent = settings.touchSens.toFixed(1);
      $('set-adssens').value = String(settings.adsSens);
      $('val-adssens').textContent = settings.adsSens.toFixed(2);
      $('set-btnsize').value = String(settings.btnSize);
      $('val-btnsize').textContent = settings.btnSize.toFixed(2);
      $('set-vol').value = String(settings.volume);
      $('val-vol').textContent = `${Math.round(settings.volume * 100)}%`;
      $('set-fov').value = String(settings.fov || 70);
      $('val-fov').textContent = `${settings.fov || 70}°`;
      $('set-exposure').value = String(settings.exposure || 1.22);
      $('val-exposure').textContent = (settings.exposure || 1.22).toFixed(2);
      $('set-crosshair').value = settings.crosshairColor || '#d4af37';
      syncToggleUi('set-rain', settings.rain !== false);
      syncToggleUi('set-dynlights', settings.dynLights !== false);
      syncToggleUi('set-sway', settings.sway !== false);
      syncToggleUi('set-fps', !!settings.showFps);
      syncToggleUi('set-inverty', !!settings.invertY);
      syncToggleUi('set-autoaim', !!settings.autoAim);
      syncToggleUi('set-haptics', !!settings.haptics);
      $('menu-settings').classList.add('show');
    };

    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (e.code === 'Escape') {
        if (state === 'playing') pauseGame();
        else if (state === 'paused') resumeGame();
        else if ($('menu-settings').classList.contains('show')) closeSettings();
        return;
      }
      if (state !== 'playing') return;
      if (e.code === 'KeyR') window.BreachWeapons.startReload();
      else if (e.code === 'KeyG') throwOrd('frag');
      else if (e.code === 'KeyQ') throwOrd('smoke');
      else if (e.code === 'KeyE') handleInteract();
      else if (e.code === 'Digit1') window.BreachWeapons.switchWeapon(0);
      else if (e.code === 'Digit2') window.BreachWeapons.switchWeapon(1);
      else if (e.code === 'Digit3') window.BreachWeapons.switchWeapon(2);
      else if (e.code === 'KeyT') toggleAutoAim();
      else if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    const canvas = $('game-canvas');
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => {
      if (state !== 'playing') return;
      const cur = window.BreachWeapons.getState().index;
      const n = window.BreachWeapons.DEFS.length;
      window.BreachWeapons.switchWeapon((cur + (e.deltaY > 0 ? 1 : n - 1)) % n);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });
    canvas.addEventListener('mousedown', (e) => {
      if (state !== 'playing') return;
      window.BreachAudio.init();
      if (e.button === 2) { adsMouse = true; window.BreachAudio.playAds(true); return; }
      if (e.button !== 0) return;
      const isTouch = settings.controls === 'touch' || (settings.controls === 'auto' && hasTouchDevice);
      if (!isTouch && !pointerLocked) {
        requestLockIfDesktop();
        draggingLook = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      }
      firingMouse = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) { adsMouse = false; window.BreachAudio.playAds(false); }
      else { firingMouse = false; draggingLook = false; }
    });
    window.addEventListener('mousemove', (e) => {
      if (state !== 'playing') return;
      const ySign = settings.invertY ? -1 : 1;
      const adsMul = settings.adsSens || 0.58;
      const sens = 0.0022 * settings.mouseSens * (player.ads ? adsMul : 1.0);
      if (pointerLocked) {
        player.yaw -= e.movementX * sens;
        player.pitch = Math.max(-1.38, Math.min(1.38, player.pitch - e.movementY * sens * ySign));
      } else if (draggingLook) {
        player.yaw -= (e.clientX - lastMouseX) * sens * 1.4;
        player.pitch = Math.max(-1.38, Math.min(1.38, player.pitch - (e.clientY - lastMouseY) * sens * 1.4 * ySign));
        lastMouseX = e.clientX; lastMouseY = e.clientY;
      }
    });

    const joyZone = $('joystick-zone');
    const joyThumb = $('joystick-thumb');
    joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.BreachAudio.init();
      joyPointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      const r = joyZone.getBoundingClientRect();
      joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      joyMaxR = r.width * 0.36;
      updateJoy(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', (e) => { if (e.pointerId === joyPointerId) updateJoy(e.clientX, e.clientY); });
    const endJoy = (e) => {
      if (e.pointerId !== joyPointerId) return;
      joyPointerId = null; touchMove.x = 0; touchMove.y = 0;
      joyThumb.style.transform = 'translate(0px, 0px)';
    };
    joyZone.addEventListener('pointerup', endJoy);
    joyZone.addEventListener('pointercancel', endJoy);
    function updateJoy(cx, cy) {
      let dx = cx - joyCenter.x, dy = cy - joyCenter.y;
      const d = Math.hypot(dx, dy);
      if (d > joyMaxR) { dx = (dx / d) * joyMaxR; dy = (dy / d) * joyMaxR; }
      joyThumb.style.transform = `translate(${dx}px, ${dy}px)`;
      touchMove.x = dx / joyMaxR; touchMove.y = dy / joyMaxR;
    }

    const lookZone = $('touch-look-zone');
    lookZone.addEventListener('pointerdown', (e) => {
      window.BreachAudio.init();
      if (lookPointerId !== null) return;
      lookPointerId = e.pointerId;
      lookZone.setPointerCapture(e.pointerId);
      lookLast = { x: e.clientX, y: e.clientY };
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookPointerId || state !== 'playing') return;
      const ySign = settings.invertY ? -1 : 1;
      const adsMul = settings.adsSens || 0.58;
      const sens = 0.0046 * settings.touchSens * (player.ads ? adsMul : 1.0);
      player.yaw -= (e.clientX - lookLast.x) * sens;
      player.pitch = Math.max(-1.38, Math.min(1.38, player.pitch - (e.clientY - lookLast.y) * sens * ySign));
      lookLast = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e) => { if (e.pointerId === lookPointerId) lookPointerId = null; };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    const bindHold = (id, onDown, onUp) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); window.BreachAudio.init(); el.classList.add('active'); onDown(); });
      const rel = (e) => { e.stopPropagation(); el.classList.remove('active'); if (onUp) onUp(); };
      el.addEventListener('pointerup', rel);
      el.addEventListener('pointercancel', rel);
    };
    bindHold('btn-fire', () => (firingTouch = true), () => (firingTouch = false));
    bindHold('btn-ads', () => {
      adsTouch = !adsTouch;
      $('btn-ads').classList.toggle('toggled', adsTouch);
      window.BreachAudio.playAds(adsTouch);
    });
    bindHold('btn-reload', () => window.BreachWeapons.startReload());
    bindHold('btn-jump', () => {
      if (player.grounded && !player.crouching) { player.vel.y = 6.8; player.grounded = false; window.BreachAudio.playJump(); }
    });
    bindHold('btn-crouch', () => { touchCrouchToggle = !touchCrouchToggle; $('btn-crouch').classList.toggle('toggled', touchCrouchToggle); });
    bindHold('btn-sprint', () => { touchSprintToggle = !touchSprintToggle; $('btn-sprint').classList.toggle('toggled', touchSprintToggle); });
    bindHold('btn-grenade', () => throwOrd('frag'));
    bindHold('btn-smoke', () => throwOrd('smoke'));
    bindHold('btn-weapon', () => window.BreachWeapons.cycleWeapon());
    bindHold('btn-aimassist', toggleAutoAim);
    bindHold('btn-interact-touch', handleInteract);
    $('interact-prompt').addEventListener('click', handleInteract);

    $('btn-start').addEventListener('click', startNewMission);
    $('btn-continue').addEventListener('click', continueMission);
    $('btn-pause').addEventListener('click', pauseGame);
    $('btn-resume').addEventListener('click', resumeGame);
    $('btn-retry-floor').addEventListener('click', retryCurrentFloor);
    $('btn-restart-mission').addEventListener('click', startNewMission);
    $('btn-main-menu').addEventListener('click', () => { writeSave(); showMainMenu(); });
    $('btn-dead-retry').addEventListener('click', retryCurrentFloor);
    $('btn-dead-restart').addEventListener('click', startNewMission);
    $('btn-dead-menu').addEventListener('click', showMainMenu);
    $('btn-victory-replay').addEventListener('click', startNewMission);
    $('btn-victory-menu').addEventListener('click', showMainMenu);

    document.querySelectorAll('.set-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        document.querySelectorAll('.set-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.set-tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
      });
    });

    $('btn-settings-open').addEventListener('click', openSettings);
    $('btn-pause-settings').addEventListener('click', openSettings);
    $('btn-settings-close').addEventListener('click', closeSettings);
    $('set-msens').addEventListener('input', (e) => ($('val-msens').textContent = parseFloat(e.target.value).toFixed(1)));
    $('set-tsens').addEventListener('input', (e) => ($('val-tsens').textContent = parseFloat(e.target.value).toFixed(1)));
    $('set-adssens').addEventListener('input', (e) => ($('val-adssens').textContent = parseFloat(e.target.value).toFixed(2)));
    $('set-btnsize').addEventListener('input', (e) => ($('val-btnsize').textContent = parseFloat(e.target.value).toFixed(2)));
    $('set-vol').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      $('val-vol').textContent = `${Math.round(v * 100)}%`;
      window.BreachAudio.setVolume(v);
    });
    $('set-fov').addEventListener('input', (e) => {
      const f = parseInt(e.target.value, 10);
      $('val-fov').textContent = `${f}°`;
      if (camera) { camera.fov = f; camera.updateProjectionMatrix(); }
    });
    $('set-exposure').addEventListener('input', (e) => {
      const ex = parseFloat(e.target.value);
      $('val-exposure').textContent = ex.toFixed(2);
      if (renderer) renderer.toneMappingExposure = ex;
    });

    const bindToggle = (id, key, after) => {
      $(id).addEventListener('click', () => {
        settings[key] = !settings[key];
        $(id).textContent = settings[key] ? 'ON' : 'OFF';
        $(id).classList.toggle('on', !!settings[key]);
        saveSettings();
        if (after) after();
      });
    };
    bindToggle('set-rain', 'rain', applyQuality);
    bindToggle('set-dynlights', 'dynLights', applyQuality);
    bindToggle('set-sway', 'sway', applyQuality);
    bindToggle('set-fps', 'showFps', applyQuality);
    bindToggle('set-inverty', 'invertY');
    bindToggle('set-autoaim', 'autoAim', applyControlLayout);
    bindToggle('set-haptics', 'haptics');

    const refreshBtn = $('btn-cloud-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        try {
          if (window.AndroidCloud && window.AndroidCloud.refreshCloud) window.AndroidCloud.refreshCloud();
        } catch (e) {}
      });
    }
    $('btn-reset-save').addEventListener('click', () => {
      clearSave();
      showBanner('SAVED PROGRESS CLEARED', 2.0);
    });
    const signOutBtn = $('btn-cloud-signout');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => {
        try {
          if (window.AndroidCloud && window.AndroidCloud.requestSignOut) {
            window.AndroidCloud.requestSignOut();
          }
        } catch (e) {}
      });
    }
  }

  function toggleAutoAim() {
    settings.autoAim = !settings.autoAim;
    saveSettings();
    applyControlLayout();
    showBanner(settings.autoAim ? 'SMART AUTO-AIM ENABLED' : 'SMART AUTO-AIM DISABLED', 1.8);
  }

  window.onAndroidBack = function () {
    if ($('menu-settings').classList.contains('show')) { $('menu-settings').classList.remove('show'); return true; }
    if (state === 'playing') { pauseGame(); return true; }
    if (state === 'paused') { resumeGame(); return true; }
    return false;
  };

  function boot() {
    updateLoading(30, 'INITIALIZING WEBGL');
    if (typeof THREE === 'undefined') {
      $('loading-screen').style.display = 'none';
      $('error-screen').style.display = 'flex';
      return;
    }
    if (!initThree()) return;

    updateLoading(58, 'BUILDING 50-STORY TOWER');
    window.BreachWorld.init(scene, settings.quality);

    updateLoading(78, 'ARMING ALPHA SQUAD');
    window.BreachWeapons.init(scene, camera);
    window.BreachAI.init(scene, onFloorCleared);

    updateLoading(95, 'CALIBRATING CONTROLS');
    bindInputs();
    refreshContinueButton();
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) hasTouchDevice = true;
    applyControlLayout();

    updateLoading(100, 'READY FOR BREACH');
    setTimeout(() => $('loading-screen').classList.add('done'), 260);

    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
