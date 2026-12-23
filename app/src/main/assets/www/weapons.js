/* First-Person Weapons with ADS, Hands, Bullet Decals, Shell Casings, Particles & Grenades */
window.BreachWeapons = (function () {
  const DEFS = [
    { id: 'm4', name: 'M4A1-S CARBINE', short: 'M4', magSize: 30, startReserve: 150, maxReserve: 210, dmg: 28, rpm: 620, reloadTime: 1.75, spread: 0.011, recoilPitch: 0.022, recoilYaw: 0.008, auto: true, range: 95, adsFov: 52, adsOffset: { x: 0, y: -0.068, z: -0.34 } },
    { id: 'mp7', name: 'MP7-X SMG', short: 'MP7', magSize: 40, startReserve: 200, maxReserve: 280, dmg: 19, rpm: 880, reloadTime: 1.4, spread: 0.018, recoilPitch: 0.016, recoilYaw: 0.012, auto: true, range: 65, adsFov: 56, adsOffset: { x: 0, y: -0.066, z: -0.33 } },
    { id: 'mk14', name: 'MK-14 EBR', short: 'EBR', magSize: 12, startReserve: 60, maxReserve: 96, dmg: 68, rpm: 240, reloadTime: 2.15, spread: 0.004, recoilPitch: 0.048, recoilYaw: 0.011, auto: false, range: 130, adsFov: 36, adsOffset: { x: 0, y: -0.076, z: -0.30 } }
  ];

  let scene = null;
  let camera = null;
  let vmRoot = null;
  let weaponMeshes = [];
  let muzzleLight = null;
  let muzzleSprite = null;
  let muzzleTimer = 0;

  let curIndex = 0;
  let ammo = [];
  let fireCooldown = 0;
  let reloading = false;
  let reloadTimer = 0;
  let reloadStage = 0;
  let switchTimer = 0;
  let pendingSwitch = -1;
  let recoilKick = 0;
  let bobPhase = 0;
  let adsLerp = 0;
  let grenades = 3;
  let smokes = 2;
  let grenadeCooldown = 0;

  let particles = [];
  let casings = [];
  let tracers = [];
  let decals = [];
  let thrown = [];

  const MAX_DECALS = 28;
  const decalGeo = new THREE.CircleGeometry(0.065, 8);
  const decalMat = new THREE.MeshBasicMaterial({ color: 0x11151a, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });

  function mat(color, rough = 0.45, metal = 0.65) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  }

  function buildWeaponModel(def) {
    const g = new THREE.Group();
    const bodyMat = mat(0x1b2128, 0.46, 0.74);
    const steelMat = mat(0x3e4958, 0.34, 0.86);
    const goldAccent = mat(0xc4a035, 0.35, 0.88);
    const gloveMat = mat(0x23262b, 0.85, 0.05);
    const sleeveMat = mat(0x1d2630, 0.9, 0.05);

    const add = (w, h, d, m, x, y, z, rx = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      g.add(mesh);
      return mesh;
    };

    if (def.id === 'm4') {
      add(0.068, 0.088, 0.34, bodyMat, 0, 0, -0.05);
      add(0.054, 0.058, 0.24, steelMat, 0, 0.008, -0.32);
      add(0.022, 0.022, 0.24, steelMat, 0, 0.01, -0.52);
      add(0.036, 0.036, 0.14, bodyMat, 0, 0.01, -0.62);
      add(0.044, 0.16, 0.068, bodyMat, 0, -0.105, -0.09, 0.16);
      add(0.056, 0.065, 0.16, bodyMat, 0, -0.005, 0.18);
      // Holosight frame
      add(0.046, 0.044, 0.07, steelMat, 0, 0.068, -0.04);
      add(0.01, 0.01, 0.01, new THREE.MeshBasicMaterial({ color: 0xf5d466 }), 0, 0.072, -0.078);
      add(0.072, 0.006, 0.22, goldAccent, 0, 0.044, -0.08);
    } else if (def.id === 'mp7') {
      add(0.062, 0.092, 0.27, bodyMat, 0, 0, -0.05);
      add(0.026, 0.026, 0.14, steelMat, 0, 0.01, -0.25);
      add(0.04, 0.15, 0.052, bodyMat, 0, -0.1, -0.02, 0.1);
      add(0.044, 0.04, 0.065, steelMat, 0, 0.068, -0.03);
      add(0.01, 0.01, 0.01, new THREE.MeshBasicMaterial({ color: 0x4ea8de }), 0, 0.072, -0.064);
      add(0.024, 0.085, 0.026, bodyMat, 0, -0.065, -0.16);
    } else {
      add(0.068, 0.082, 0.44, bodyMat, 0, 0, -0.08);
      add(0.052, 0.05, 0.28, steelMat, 0, 0.01, -0.4);
      add(0.02, 0.02, 0.28, steelMat, 0, 0.015, -0.64);
      add(0.046, 0.125, 0.068, steelMat, 0, -0.09, -0.11);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 10), bodyMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.076, -0.08);
      g.add(scope);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 10), new THREE.MeshBasicMaterial({ color: 0xd4af37 }));
      lens.position.set(0, 0.076, 0.042);
      g.add(lens);
      add(0.072, 0.008, 0.24, goldAccent, 0, 0.044, -0.18);
    }

    // Visible gloved tactical arms/hands
    add(0.068, 0.075, 0.095, gloveMat, 0.018, -0.075, 0.04);
    const rArm = add(0.078, 0.078, 0.26, sleeveMat, 0.095, -0.155, 0.19);
    rArm.rotation.y = -0.35; rArm.rotation.x = 0.25;
    add(0.072, 0.068, 0.1, gloveMat, -0.025, -0.048, def.id === 'mp7' ? -0.14 : -0.25);
    const lArm = add(0.076, 0.076, 0.34, sleeveMat, -0.125, -0.155, -0.06);
    lArm.rotation.y = 0.52; lArm.rotation.x = 0.32;

    g.visible = false;
    return g;
  }

  function init(threeScene, threeCamera) {
    scene = threeScene;
    camera = threeCamera;
    vmRoot = new THREE.Group();
    vmRoot.position.set(0.24, -0.24, -0.44);
    camera.add(vmRoot);

    weaponMeshes = DEFS.map((d) => {
      const m = buildWeaponModel(d);
      vmRoot.add(m);
      return m;
    });

    const flashGeo = new THREE.OctahedronGeometry(0.11, 0);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.92 });
    muzzleSprite = new THREE.Mesh(flashGeo, flashMat);
    muzzleSprite.position.set(0, 0.01, -0.7);
    muzzleSprite.visible = false;
    vmRoot.add(muzzleSprite);

    muzzleLight = new THREE.PointLight(0xffb84d, 0, 12);
    muzzleLight.position.set(0, 0.05, -0.9);
    vmRoot.add(muzzleLight);

    reset();
  }

  function reset() {
    ammo = DEFS.map((d) => ({ mag: d.magSize, res: d.startReserve }));
    curIndex = 0;
    reloading = false;
    reloadTimer = 0;
    switchTimer = 0;
    pendingSwitch = -1;
    fireCooldown = 0;
    recoilKick = 0;
    adsLerp = 0;
    grenades = 3;
    smokes = 2;
    grenadeCooldown = 0;
    weaponMeshes.forEach((m, i) => (m.visible = i === 0));
    clearEffects();
  }

  function clearEffects() {
    particles.forEach((p) => scene.remove(p.mesh));
    casings.forEach((c) => scene.remove(c.mesh));
    tracers.forEach((t) => scene.remove(t.mesh));
    decals.forEach((d) => scene.remove(d));
    thrown.forEach((g) => scene.remove(g.mesh));
    particles = []; casings = []; tracers = []; decals = []; thrown = [];
  }

  function getState() {
    const def = DEFS[curIndex];
    return {
      index: curIndex,
      def,
      mag: ammo[curIndex].mag,
      res: ammo[curIndex].res,
      reloading,
      reloadProgress: reloading ? 1 - Math.max(0, reloadTimer / def.reloadTime) : 0,
      ads: adsLerp,
      grenades,
      smokes,
      defs: DEFS
    };
  }

  function serializeState() {
    return {
      curIndex,
      ammo: ammo.map((a) => ({ mag: a.mag, res: a.res })),
      grenades,
      smokes
    };
  }

  function restoreState(s) {
    if (!s) return;
    curIndex = Math.max(0, Math.min(DEFS.length - 1, s.curIndex || 0));
    if (Array.isArray(s.ammo) && s.ammo.length === DEFS.length) {
      ammo = s.ammo.map((a) => ({ mag: a.mag, res: a.res }));
    }
    grenades = typeof s.grenades === 'number' ? s.grenades : 3;
    smokes = typeof s.smokes === 'number' ? s.smokes : 2;
    reloading = false;
    switchTimer = 0;
    pendingSwitch = -1;
    weaponMeshes.forEach((m, i) => (m.visible = i === curIndex));
  }

  function switchWeapon(idx) {
    if (idx === curIndex || idx < 0 || idx >= DEFS.length || switchTimer > 0) return;
    pendingSwitch = idx;
    switchTimer = 0.26;
    reloading = false;
    window.BreachAudio.playSwitch();
  }

  function cycleWeapon() { switchWeapon((curIndex + 1) % DEFS.length); }

  function startReload() {
    const def = DEFS[curIndex];
    const st = ammo[curIndex];
    if (reloading || switchTimer > 0 || st.mag >= def.magSize || st.res <= 0) return false;
    reloading = true;
    reloadTimer = def.reloadTime;
    reloadStage = 0;
    window.BreachAudio.playReload('out');
    return true;
  }

  function resupply() {
    DEFS.forEach((d, i) => {
      ammo[i].res = Math.min(d.maxReserve, ammo[i].res + Math.round(d.magSize * 1.5));
    });
    grenades = Math.min(5, grenades + 1);
    smokes = Math.min(4, smokes + 1);
  }

  function spawnImpact(point, isEnemy = false) {
    const count = isEnemy ? 6 : 6;
    const col = isEnemy ? 0xc0392b : 0xdcc8a2;
    const geo = new THREE.BoxGeometry(0.058, 0.058, 0.058);
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92 });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.copy(point);
      scene.add(mesh);
      particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.2,
        vy: Math.random() * 3.4 + 0.8,
        vz: (Math.random() - 0.5) * 4.2,
        life: 0.34 + Math.random() * 0.26,
        grav: 11.5
      });
    }
    if (!isEnemy) {
      // Pooled subtle bullet mark facing camera
      const d = new THREE.Mesh(decalGeo, decalMat);
      d.position.copy(point);
      d.lookAt(camera.position);
      d.position.addScaledVector(new THREE.Vector3().subVectors(camera.position, point).normalize(), 0.02);
      scene.add(d);
      decals.push(d);
      if (decals.length > MAX_DECALS) {
        const old = decals.shift();
        scene.remove(old);
      }
    }
  }

  function spawnMuzzleSmoke() {
    const wp = new THREE.Vector3(0, 0.02, -0.72);
    vmRoot.localToWorld(wp);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xbac4cf, transparent: true, opacity: 0.35, depthWrite: false })
    );
    m.position.copy(wp);
    scene.add(m);
    particles.push({ mesh: m, vx: (Math.random() - 0.5) * 0.3, vy: 0.65, vz: (Math.random() - 0.5) * 0.3, life: 0.28, grav: 0, scaleRate: 4.5 });
  }

  function spawnTracer(from, to, color = 0xffe49e) {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.74 }));
    scene.add(line);
    tracers.push({ mesh: line, life: 0.055 });
  }

  function ejectShell() {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.018, 0.048),
      new THREE.MeshBasicMaterial({ color: 0xd4af37 })
    );
    const worldPos = new THREE.Vector3(0.08, 0.02, -0.1);
    vmRoot.localToWorld(worldPos);
    mesh.position.copy(worldPos);
    const right = new THREE.Vector3(1, 0.65, 0).applyQuaternion(camera.quaternion).normalize();
    scene.add(mesh);
    casings.push({
      mesh,
      vx: right.x * (2.1 + Math.random() * 0.8),
      vy: 1.5 + Math.random() * 0.8,
      vz: right.z * (2.1 + Math.random() * 0.8),
      life: 0.68
    });
  }

  function tryFire(playerState, onShotHit) {
    const def = DEFS[curIndex];
    const st = ammo[curIndex];
    if (fireCooldown > 0 || reloading || switchTimer > 0) return false;
    if (st.mag <= 0) {
      fireCooldown = 0.25;
      window.BreachAudio.playDryFire();
      startReload();
      return false;
    }

    st.mag--;
    fireCooldown = 60 / def.rpm;
    recoilKick = Math.min(1, recoilKick + (playerState.ads ? 0.34 : 0.54));

    muzzleSprite.visible = true;
    muzzleSprite.rotation.z = Math.random() * Math.PI * 2;
    muzzleSprite.scale.setScalar(0.85 + Math.random() * 0.5);
    muzzleLight.intensity = 3.4;
    muzzleTimer = 0.045;

    window.BreachAudio.playShot(def.id, 1.0, false);
    ejectShell();
    spawnMuzzleSmoke();

    let spread = def.spread;
    if (playerState.ads) spread *= 0.38;
    if (playerState.crouching) spread *= 0.58;
    if (playerState.speed > 3.2) spread *= 1.9;
    else if (playerState.speed > 0.6 && !playerState.ads) spread *= 1.32;

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const origin = camera.position.clone();
    const worldHit = window.BreachWorld.raycastWalls(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, def.range, false);
    const enemyHit = window.BreachAI.raycastEnemies(origin, dir, worldHit.dist, playerState.floor);

    const muzzleWorld = new THREE.Vector3(0, 0.01, -0.68);
    vmRoot.localToWorld(muzzleWorld);

    if (enemyHit) {
      const dmg = enemyHit.headshot ? Math.round(def.dmg * 1.85) : def.dmg;
      const killed = window.BreachAI.damageEnemy(enemyHit.enemy, dmg, origin);
      spawnImpact(enemyHit.point, true);
      spawnTracer(muzzleWorld, enemyHit.point, 0xffe49e);
      if (onShotHit) onShotHit(true, killed, enemyHit.headshot);
    } else if (worldHit.hit) {
      const pt = origin.clone().addScaledVector(dir, worldHit.dist);
      spawnImpact(pt, false);
      spawnTracer(muzzleWorld, pt, 0xffe49e);
      if (onShotHit) onShotHit(false, false, false);
    } else {
      spawnTracer(muzzleWorld, origin.clone().addScaledVector(dir, 45), 0xffe49e);
    }

    window.BreachAI.alertSound(origin.x, origin.z, playerState.floor, 22);

    if (st.mag === 0 && st.res > 0) startReload();
    const recScale = playerState.ads ? 0.55 : 1.0;
    return {
      recoilPitch: def.recoilPitch * recScale,
      recoilYaw: (Math.random() - 0.5) * def.recoilYaw * 2 * recScale
    };
  }

  function throwGrenade(type, origin, dir, floor) {
    if (grenadeCooldown > 0) return false;
    if (type === 'frag' && grenades <= 0) return false;
    if (type === 'smoke' && smokes <= 0) return false;

    if (type === 'frag') grenades--;
    else smokes--;
    grenadeCooldown = 0.85;

    const col = type === 'frag' ? 0x3b4d36 : 0x7c8794;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), mat(col, 0.5, 0.4));
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), new THREE.MeshBasicMaterial({ color: type === 'frag' ? 0xff3b30 : 0x4ea8de }));
    led.position.y = 0.12;
    g.add(body, led);
    g.position.copy(origin).addScaledVector(dir, 0.7);
    scene.add(g);

    const speed = 15.8;
    thrown.push({
      type, mesh: g, led,
      pos: g.position.clone(),
      vel: new THREE.Vector3(dir.x * speed, dir.y * speed + 3.8, dir.z * speed),
      fuse: type === 'frag' ? 2.0 : 1.05,
      floor
    });
    window.BreachAudio.playGrenadeThrow();
    return true;
  }

  function detonateFrag(pos, onExplosion) {
    window.BreachAudio.playExplosion(1.0);
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.92 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(1.45, 10, 10), fireMat);
    core.position.copy(pos);
    scene.add(core);
    particles.push({ mesh: core, vx: 0, vy: 0.4, vz: 0, life: 0.45, grav: 0, scaleRate: 6.5 });

    for (let i = 0; i < 18; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffd27a : 0x555555 }));
      sp.position.copy(pos);
      scene.add(sp);
      particles.push({
        mesh: sp,
        vx: (Math.random() - 0.5) * 14,
        vy: Math.random() * 10 + 2,
        vz: (Math.random() - 0.5) * 14,
        life: 0.55 + Math.random() * 0.45,
        grav: 16
      });
    }

    const fl = window.BreachWorld.detectFloor(pos.y, pos.z);
    window.BreachAI.alertSound(pos.x, pos.z, fl, 30);
    if (onExplosion) onExplosion(pos, 7.5, 140);
  }

  function update(dt, playerState, onExplosion) {
    if (fireCooldown > 0) fireCooldown -= dt;
    if (grenadeCooldown > 0) grenadeCooldown -= dt;
    recoilKick = Math.max(0, recoilKick - dt * 5.2);

    const def = DEFS[curIndex];
    const targetAds = playerState.ads && !reloading && switchTimer <= 0 ? 1 : 0;
    adsLerp += (targetAds - adsLerp) * Math.min(1, dt * 13);

    // Smooth camera FOV zoom for ADS!
    const desiredFov = 70 + (def.adsFov - 70) * adsLerp;
    if (Math.abs(camera.fov - desiredFov) > 0.05) {
      camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * 14);
      camera.updateProjectionMatrix();
    }

    if (muzzleTimer > 0) {
      muzzleTimer -= dt;
      if (muzzleTimer <= 0) {
        muzzleSprite.visible = false;
        muzzleLight.intensity = 0;
      }
    }

    let switchDrop = 0;
    if (switchTimer > 0) {
      switchTimer -= dt;
      if (pendingSwitch >= 0 && switchTimer <= 0.13) {
        weaponMeshes[curIndex].visible = false;
        curIndex = pendingSwitch;
        weaponMeshes[curIndex].visible = true;
        pendingSwitch = -1;
      }
      switchDrop = Math.sin((switchTimer / 0.26) * Math.PI) * 0.26;
    }

    let reloadDrop = 0, reloadTilt = 0;
    if (reloading) {
      reloadTimer -= dt;
      const pct = 1 - Math.max(0, reloadTimer / def.reloadTime);
      if (reloadStage === 0 && pct > 0.45) {
        reloadStage = 1;
        window.BreachAudio.playReload('in');
      } else if (reloadStage === 1 && pct > 0.82) {
        reloadStage = 2;
        window.BreachAudio.playReload('bolt');
      }
      reloadDrop = Math.sin(pct * Math.PI) * 0.18;
      reloadTilt = Math.sin(pct * Math.PI) * 0.55;
      if (reloadTimer <= 0) {
        const need = def.magSize - ammo[curIndex].mag;
        const take = Math.min(need, ammo[curIndex].res);
        ammo[curIndex].mag += take;
        ammo[curIndex].res -= take;
        reloading = false;
      }
    }

    const moveFactor = Math.min(1, playerState.speed / 4.5) * (1 - adsLerp * 0.72);
    bobPhase += dt * (2.6 + moveFactor * 7.8);
    const swayX = Math.sin(bobPhase) * 0.011 * moveFactor;
    const swayY = Math.abs(Math.cos(bobPhase)) * 0.009 * moveFactor;

    const basePosX = 0.24 + (def.adsOffset.x - 0.24) * adsLerp;
    const basePosY = -0.24 + (def.adsOffset.y - (-0.24)) * adsLerp;
    const basePosZ = -0.44 + (def.adsOffset.z - (-0.44)) * adsLerp;
    vmRoot.position.set(basePosX + swayX, basePosY - swayY - switchDrop - reloadDrop, basePosZ + recoilKick * 0.065);
    vmRoot.rotation.set(recoilKick * 0.1 - reloadTilt * 0.45, 0, reloadTilt * 0.35);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); continue; }
      p.vy -= (p.grav || 0) * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.scaleRate) {
        const s = 1 + (0.45 - p.life) * p.scaleRate;
        p.mesh.scale.setScalar(s);
        p.mesh.material.opacity = Math.max(0, p.life * 2);
      }
    }
    for (let i = casings.length - 1; i >= 0; i--) {
      const c = casings[i];
      c.life -= dt;
      if (c.life <= 0) { scene.remove(c.mesh); casings.splice(i, 1); continue; }
      c.vy -= 14 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += dt * 14;
      c.mesh.rotation.z += dt * 9;
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      if (t.life <= 0) { scene.remove(t.mesh); t.mesh.geometry.dispose(); tracers.splice(i, 1); }
    }

    const W = window.BreachWorld;
    for (let i = thrown.length - 1; i >= 0; i--) {
      const g = thrown[i];
      g.fuse -= dt;
      g.vel.y -= 17.5 * dt;
      const next = g.pos.clone().addScaledVector(g.vel, dt);

      const surf = W.sampleFloorY(next.x, next.z, g.pos.y);
      if (next.y < surf.y + 0.12) {
        next.y = surf.y + 0.12;
        if (Math.abs(g.vel.y) > 1.5) window.BreachAudio.playBounce(Math.min(1, Math.abs(g.vel.y) / 8));
        g.vel.y = -g.vel.y * 0.42;
        g.vel.x *= 0.68;
        g.vel.z *= 0.68;
      }

      const cols = W.getAllColliders(next.y);
      const prevX = next.x, prevZ = next.z;
      W.resolveCircleAABB(next, 0.16, 0.25, cols);
      if (Math.abs(next.x - prevX) > 0.005) { g.vel.x = -g.vel.x * 0.52; window.BreachAudio.playBounce(0.5); }
      if (Math.abs(next.z - prevZ) > 0.005) { g.vel.z = -g.vel.z * 0.52; window.BreachAudio.playBounce(0.5); }

      g.pos.copy(next);
      g.mesh.position.copy(next);
      g.mesh.rotation.x += dt * 7;
      g.mesh.rotation.z += dt * 5;
      if (g.type === 'frag') g.led.visible = Math.sin(g.fuse * 26) > 0;

      if (g.fuse <= 0) {
        scene.remove(g.mesh);
        if (g.type === 'frag') detonateFrag(g.pos, onExplosion);
        else { window.BreachAudio.playSmoke(); W.addSmokeCloud(g.pos.x, surf.y, g.pos.z); }
        thrown.splice(i, 1);
      }
    }
  }

  return {
    DEFS, init, reset, getState, serializeState, restoreState,
    switchWeapon, cycleWeapon, startReload, resupply,
    tryFire, throwGrenade, spawnImpact, spawnTracer, update, clearEffects
  };
})();
