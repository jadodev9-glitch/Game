/* Tactical Enemy AI (6 States, Laser Sights, Sculpted Anatomical Operators & Full-Body Animations) */
window.BreachAI = (function () {
  let scene = null;
  let enemies = [];
  let teammates = [];
  let spawnedFloors = new Set();
  let clearedFloors = new Set();
  let combatTokens = 0;
  let onFloorClearedCb = null;
  let globalTime = 0;

  const TEAM_NAMES = ['VANGUARD', 'SPECTRE', 'ROOK'];

  // Shared lightweight geometries & shadow texture for crisp performance
  let shadowDiscGeo = null;
  let shadowDiscMat = null;

  function ensureSharedResources() {
    if (shadowDiscGeo) return;
    shadowDiscGeo = new THREE.CircleGeometry(0.46, 16);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.58)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    shadowDiscMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false
    });
  }

  function makeOperatorMesh(isEnemy, isHeavy = false, isCommander = false) {
    ensureSharedResources();
    const g = new THREE.Group();
    const scale = isCommander ? 1.18 : (isHeavy ? 1.11 : 1.0);
    const bodyColor = isEnemy ? (isCommander ? 0x1a1516 : (isHeavy ? 0x1f191b : 0x262b33)) : 0x1d3145;
    const vestColor = isEnemy ? (isCommander ? 0x332417 : (isHeavy ? 0x342428 : 0x302b2d)) : 0x172536;
    const gearColor = isEnemy ? 0x181b20 : 0x141d26;
    const accentColor = isEnemy ? (isCommander ? 0xf5d466 : (isHeavy ? 0xff453a : 0xe8423a)) : 0x4ea8de;
    const nvgColor = isEnemy ? (isCommander ? 0xf5d466 : 0xff3b30) : 0x38bdf8;
    const bootColor = 0x101317;

    const bMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.78, metalness: 0.14 });
    const vMat = new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.52, metalness: 0.36 });
    const gMat = new THREE.MeshStandardMaterial({ color: gearColor, roughness: 0.62, metalness: 0.32 });
    const aMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const nvgMat = new THREE.MeshBasicMaterial({ color: nvgColor });
    const bootMat = new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.85, metalness: 0.16 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x38322c, roughness: 0.86, metalness: 0.04 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: isEnemy ? 0x202124 : 0x1b2938, roughness: 0.42, metalness: 0.44 });
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x181d24, roughness: 0.3, metalness: 0.88 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.28, metalness: 0.92 });
    const goldTrim = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.26, metalness: 0.9 });

    // Grounded contact shadow disc so operators never look floating
    const cShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    cShadow.position.y = 0.025;
    g.add(cShadow);

    // Commander subtle tactical aura ring
    if (isCommander) {
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(0.56, 0.66, 28),
        new THREE.MeshBasicMaterial({ color: 0xf5d466, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.03;
      g.add(aura);
    }

    // --- ANATOMICALLY SCULPTED LEGS (Rounded Hip -> Tapered Thigh -> Knee Joint -> Shin -> Contoured Boot) ---
    const thighW = isHeavy || isCommander ? 0.105 : 0.092;
    const shinW = isHeavy || isCommander ? 0.088 : 0.076;
    const buildLeg = (xOff) => {
      const hip = new THREE.Group();
      hip.position.set(xOff, 0.87, 0);

      const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(thighW * 0.98, 10, 8), bMat);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(thighW * 1.02, thighW * 0.84, 0.41, 10), bMat);
      thigh.position.set(0, -0.21, 0);

      // Thigh tactical holster/pouch strap
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(thighW * 0.98, thighW * 0.96, 0.045, 10), gMat);
      strap.position.set(0, -0.18, 0);
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.1), gMat);
      pouch.position.set(xOff < 0 ? -thighW * 0.95 : thighW * 0.95, -0.19, 0.02);

      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);

      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(shinW * 1.0, 10, 8), bMat);
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(shinW * 0.72, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), vMat);
      kneeCap.rotation.x = Math.PI / 2;
      kneeCap.position.set(0, 0.0, 0.055);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(shinW * 0.98, shinW * 0.76, 0.36, 10), bMat);
      shin.position.set(0, -0.18, 0);

      // Heavy shin guard plates
      if (isHeavy || isCommander) {
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.25, 0.045), vMat);
        sg.position.set(0, -0.18, 0.072);
        knee.add(sg);
      }

      // Contoured tactical boot with ankle cuff, toe box & sole
      const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.09, 10), bootMat);
      bootAnkle.position.set(0, -0.37, 0);
      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.078, 0.25), bootMat);
      bootFoot.position.set(0, -0.415, 0.052);
      const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.066, 8, 6), bootMat);
      bootToe.scale.set(1.0, 0.62, 1.0);
      bootToe.position.set(0, -0.418, 0.165);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.028, 0.275), gMat);
      sole.position.set(0, -0.448, 0.056);

      knee.add(kneeJoint, kneeCap, shin, bootAnkle, bootFoot, bootToe, sole);
      hip.add(hipJoint, thigh, strap, pouch, knee);
      return { hip, knee };
    };
    const legL = buildLeg(-0.125);
    const legR = buildLeg(0.125);

    // Sculpted Pelvis & Utility Belt
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.165, 0.18, 12), bMat);
    pelvis.scale.set(1.18, 1.0, 0.78);
    pelvis.position.set(0, 0.89, 0);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.198, 0.196, 0.085, 12), bootMat);
    belt.scale.set(1.18, 1.0, 0.8);
    belt.position.set(0, 0.94, 0);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.03), isCommander ? goldTrim : steelMat);
    buckle.position.set(0, 0.94, 0.155);
    g.add(pelvis, belt, buckle);

    // --- SCULPTED UPPER BODY PIVOT (Waist -> Ribcage -> Chest -> Ballistic Carrier -> Backpack) ---
    const upper = new THREE.Group();
    upper.position.set(0, 0.96, 0);

    // Tapered athletic torso
    const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.17, 0.24, 12), bMat);
    abdomen.scale.set(1.15, 1.0, 0.76);
    abdomen.position.set(0, 0.12, 0);
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.195, 0.32, 12), bMat);
    chest.scale.set(1.22, 1.0, 0.78);
    chest.position.set(0, 0.36, 0);
    upper.add(abdomen, chest);

    // Contoured ballistic plate carrier (front & back angled armor plates)
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.38, 0.29), vMat);
    plate.position.set(0, 0.32, 0.01);
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.32, 0.055), vMat);
    frontPlate.position.set(0, 0.34, 0.175);
    frontPlate.rotation.x = -0.08;
    const chestRigBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.065), isCommander ? goldTrim : gMat);
    chestRigBar.position.set(0, 0.45, 0.17);
    // Triple MOLLE magazine pouches
    [-0.1, 0, 0.1].forEach((mx) => {
      const mp = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.125, 0.062), gMat);
      mp.position.set(mx, 0.21, 0.205);
      upper.add(mp);
    });
    // Neck collar guard (bigger for Heavy / Commander)
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.145, isHeavy || isCommander ? 0.13 : 0.085, 12),
      vMat
    );
    collar.position.set(0, 0.555, 0);

    // Shoulder harness straps
    [-0.13, 0.13].forEach((sx) => {
      const shStrap = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 0.3), gMat);
      shStrap.position.set(sx, 0.515, 0);
      upper.add(shStrap);
    });

    // Commander armored waist coat-tails
    if (isCommander) {
      const coatL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.045), vMat);
      coatL.position.set(-0.14, -0.06, -0.17);
      coatL.rotation.x = 0.14;
      const coatR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.045), vMat);
      coatR.position.set(0.14, -0.06, -0.17);
      coatR.rotation.x = 0.14;
      upper.add(coatL, coatR);
    }

    // Tactical hydration/radio backpack + angled comms whip antenna
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.34, 0.14), gMat);
    pack.position.set(0, 0.33, -0.2);
    const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.28, 10), gMat);
    packTop.rotation.z = Math.PI / 2;
    packTop.position.set(0, 0.49, -0.2);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.44, 6), steelMat);
    ant.position.set(0.11, 0.65, -0.22);
    ant.rotation.x = -0.14;
    upper.add(plate, frontPlate, chestRigBar, collar, pack, packTop, ant);

    // --- HEAD, BALACLAVA, OPS-CORE HELMET, EAR-PRO & DUAL-TUBE NVGs ---
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.62, 0);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.084, 0.11, 10), skinMat);
    neck.position.set(0, -0.02, 0);
    // Rounded sculpted head + balaclava
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
    skull.scale.set(0.95, 1.08, 1.02);
    skull.position.set(0, 0.11, 0);
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.078, 0.11, 10), bMat);
    jaw.position.set(0, 0.04, 0.02);
    // Balaclava face mask wrapping lower face
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.055), aMat);
    visor.position.set(0, 0.115, 0.105);

    // OPS-CORE High-Cut Ballistic Helmet shell
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), helmetMat);
    helmet.scale.set(1.02, 0.98, 1.08);
    helmet.position.set(0, 0.14, -0.005);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.08), helmetMat);
    brim.position.set(0, 0.152, 0.115);

    // Side comms headset ear cups (Peltor style)
    [-0.142, 0.142].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 10), gMat);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(ex, 0.095, -0.01);
      headGroup.add(ear);
    });

    // Dual-tube NVG mount with glowing lenses
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.065), gunMat);
    nvgMount.position.set(0, 0.215, 0.14);
    const nvgL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.085, 8), gunMat);
    nvgL.rotation.x = Math.PI / 2;
    nvgL.position.set(-0.032, 0.182, 0.158);
    const nvgR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.085, 8), gunMat);
    nvgR.rotation.x = Math.PI / 2;
    nvgR.position.set(0.032, 0.182, 0.158);
    const lensL = new THREE.Mesh(new THREE.CircleGeometry(0.016, 8), nvgMat);
    lensL.position.set(-0.032, 0.182, 0.203);
    const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.016, 8), nvgMat);
    lensR.position.set(0.032, 0.182, 0.203);

    // Heavy armored ballistic face shield
    if (isHeavy) {
      const fShield = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.022), new THREE.MeshStandardMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.34, roughness: 0.1, metalness: 0.85
      }));
      fShield.position.set(0, 0.1, 0.155);
      headGroup.add(fShield);
    }

    headGroup.add(neck, skull, jaw, visor, helmet, brim, nvgMount, nvgL, nvgR, lensL, lensR);
    upper.add(headGroup);

    // --- SCULPTED ARMS, SHOULDERS, ELBOWS & GLOVED HANDS ---
    const armR = isHeavy || isCommander ? 0.072 : 0.062;
    // Left Shoulder + Upper Arm + Forearm reaching to rifle foregrip
    const shBallL = new THREE.Mesh(new THREE.SphereGeometry(armR * 1.18, 10, 8), bMat);
    shBallL.position.set(-0.275, 0.45, 0);
    const pldL = new THREE.Mesh(new THREE.SphereGeometry(isHeavy || isCommander ? 0.115 : 0.088, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), vMat);
    pldL.rotation.z = Math.PI * 0.35;
    pldL.position.set(-0.295, 0.47, 0);
    const iffL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.055, 0.085), aMat);
    iffL.position.set(-0.348, 0.43, 0);

    const upperArmL = new THREE.Mesh(new THREE.CylinderGeometry(armR, armR * 0.88, 0.28, 10), bMat);
    upperArmL.position.set(-0.24, 0.33, 0.09);
    upperArmL.rotation.x = 0.82;
    upperArmL.rotation.z = -0.18;
    const elbowL = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.88, 8, 8), gMat);
    elbowL.position.set(-0.19, 0.25, 0.21);
    const foreArmL = new THREE.Mesh(new THREE.CylinderGeometry(armR * 0.82, armR * 0.72, 0.28, 10), bMat);
    foreArmL.position.set(-0.07, 0.31, 0.31);
    foreArmL.rotation.x = Math.PI * 0.46;
    foreArmL.rotation.z = -0.68;
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.062, 0.085), bootMat);
    handL.position.set(0.09, 0.34, 0.39);

    // Right Shoulder + Upper Arm + Forearm on pistol grip
    const shBallR = new THREE.Mesh(new THREE.SphereGeometry(armR * 1.18, 10, 8), bMat);
    shBallR.position.set(0.275, 0.45, 0);
    const pldR = new THREE.Mesh(new THREE.SphereGeometry(isHeavy || isCommander ? 0.115 : 0.088, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), vMat);
    pldR.rotation.z = -Math.PI * 0.35;
    pldR.position.set(0.295, 0.47, 0);
    const iffR = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.055, 0.085), aMat);
    iffR.position.set(0.348, 0.43, 0);

    const upperArmR = new THREE.Mesh(new THREE.CylinderGeometry(armR, armR * 0.88, 0.27, 10), bMat);
    upperArmR.position.set(0.25, 0.35, 0.07);
    upperArmR.rotation.x = 0.65;
    const elbowR = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.88, 8, 8), gMat);
    elbowR.position.set(0.23, 0.28, 0.17);
    const foreArmR = new THREE.Mesh(new THREE.CylinderGeometry(armR * 0.82, armR * 0.72, 0.22, 10), bMat);
    foreArmR.position.set(0.21, 0.32, 0.25);
    foreArmR.rotation.x = Math.PI * 0.54;
    const handR = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.062, 0.085), bootMat);
    handR.position.set(0.19, 0.33, 0.31);

    upper.add(
      shBallL, pldL, iffL, upperArmL, elbowL, foreArmL, handL,
      shBallR, pldR, iffR, upperArmR, elbowR, foreArmR, handR
    );

    // --- DETAILED TACTICAL WEAPON ---
    const gunGroup = new THREE.Group();
    gunGroup.position.set(0.16, 0.355, 0.25);
    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.088, isHeavy ? 0.62 : 0.52), gunMat);
    gunBody.position.set(0, 0, 0.12);
    const gunRail = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.018, 0.38), steelMat);
    gunRail.position.set(0, 0.052, 0.12);
    const gunOptic = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.07), steelMat);
    gunOptic.position.set(0, 0.078, 0.04);
    const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, isHeavy ? 0.34 : 0.28, 10), steelMat);
    gunBarrel.rotation.x = Math.PI / 2;
    gunBarrel.position.set(0, 0.01, isHeavy ? 0.56 : 0.49);
    const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 10), gunMat);
    supp.rotation.x = Math.PI / 2;
    supp.position.set(0, 0.01, isHeavy ? 0.68 : 0.58);
    const gunStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.075, 0.16), gunMat);
    gunStock.position.set(0, -0.012, -0.18);
    const gunMag = isHeavy
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.07, 10), gunMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.14, 0.062), gunMat);
    if (isHeavy) { gunMag.rotation.x = Math.PI / 2; gunMag.position.set(0, -0.08, 0.12); }
    else gunMag.position.set(0, -0.085, 0.11);

    // Multi-plane bright muzzle flash star
    const mFlash = new THREE.Group();
    const fCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: isEnemy ? 0xffe09c : 0xa5e4ff }));
    const fRing = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.09), new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff8c2b : 0x52b6f0, side: THREE.DoubleSide }));
    mFlash.add(fCore, fRing);
    mFlash.position.set(0, 0.01, isHeavy ? 0.78 : 0.68);
    mFlash.visible = false;

    gunGroup.add(gunBody, gunRail, gunOptic, gunBarrel, supp, gunStock, gunMag, mFlash);
    upper.add(gunGroup);

    // Subtle red laser-sight beam for aiming enemies
    let laser = null;
    if (isEnemy) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0.16, 0.365, 0.68),
        new THREE.Vector3(0.16, 0.365, 9.2)
      ]);
      laser = new THREE.Line(lGeo, new THREE.LineBasicMaterial({ color: isCommander ? 0xf5d466 : 0xff3b30, transparent: true, opacity: 0.34 }));
      laser.visible = false;
      upper.add(laser);
    }

    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.072), new THREE.MeshBasicMaterial({ color: 0x0b0f14, side: THREE.DoubleSide }));
    hpBg.position.set(0, 2.08, 0);
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.044), new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide }));
    hpFill.position.set(0, 2.08, 0.005);
    hpBg.visible = isCommander;
    hpFill.visible = isCommander;

    g.add(legL.hip, legR.hip, upper, hpBg, hpFill);
    g.scale.setScalar(scale);

    return { group: g, legL, legR, upper, headGroup, gunGroup, hpBg, hpFill, mFlash, laser, plate };
  }

  function init(threeScene, onFloorCleared) {
    scene = threeScene;
    onFloorClearedCb = onFloorCleared || null;
    reset();
  }

  function clearAll() {
    enemies.forEach((e) => scene.remove(e.mesh.group));
    teammates.forEach((t) => scene.remove(t.mesh.group));
    enemies = [];
    teammates = [];
    spawnedFloors.clear();
    clearedFloors.clear();
  }

  function reset() {
    clearAll();
    const startOffsets = [
      { x: -2.2, z: 34.8 },
      { x: 2.2, z: 34.8 },
      { x: 0.0, z: 36.2 }
    ];
    for (let i = 0; i < 3; i++) {
      const m = makeOperatorMesh(false, false, false);
      const y = window.BreachWorld.STREET_Y + 0.18;
      m.group.position.set(startOffsets[i].x, y, startOffsets[i].z);
      m.group.rotation.y = Math.PI;
      scene.add(m.group);
      teammates.push({
        id: i, name: TEAM_NAMES[i], mesh: m,
        pos: new THREE.Vector3(startOffsets[i].x, y, startOffsets[i].z),
        yaw: Math.PI, hp: 75, maxHp: 75, alive: true, floor: 0,
        state: 'FOLLOW', fireCd: 0.5 + Math.random() * 0.5,
        flashTimer: 0, gunRecoil: 0, hitFlinch: 0, walkPhase: i * 1.1, stuckTimer: 0
      });
    }
  }

  function positionSquadAt(x, y, z, floor) {
    const offsets = [[-2.0, 1.8], [2.0, 1.8], [0.0, 2.8]];
    const W = window.BreachWorld;
    teammates.forEach((t, i) => {
      t.pos.set(x + offsets[i][0], y, z + offsets[i][1]);
      const cols = W.getAllColliders(y);
      W.resolveCircleAABB(t.pos, 0.36, 1.7, cols);
      t.floor = floor;
      t.alive = true;
      t.hp = t.maxHp;
      t.state = 'FOLLOW';
      t.mesh.group.rotation.set(0, Math.PI, 0);
      t.mesh.group.position.copy(t.pos);
    });
  }

  function spawnFloorEnemies(f) {
    if (spawnedFloors.has(f) || clearedFloors.has(f) || f < 1 || f > window.BreachWorld.MAX_FLOOR) return;
    const fl = window.BreachWorld.getLoadedFloor(f);
    if (!fl) return;
    spawnedFloors.add(f);
    const baseY = fl.baseY;
    const hpBase = 100 + Math.min(60, Math.floor(f * 1.15));

    fl.enemySpawns.forEach((sp, idx) => {
      const isCommander = !!sp.commander;
      const isHeavy = isCommander || !!sp.heavy || (f >= 35 && Math.random() < 0.28);
      const maxHp = isCommander ? Math.round(hpBase * 1.85) : (isHeavy ? Math.round(hpBase * 1.32) : hpBase);
      const m = makeOperatorMesh(true, isHeavy, isCommander);
      m.group.position.set(sp.x, baseY, sp.z);
      scene.add(m.group);
      enemies.push({
        floor: f, isHeavy, isCommander, mesh: m,
        pos: new THREE.Vector3(sp.x, baseY, sp.z),
        homePos: new THREE.Vector3(sp.x, baseY, sp.z),
        patrolTarget: new THREE.Vector3(sp.patrol.x, baseY, sp.patrol.z),
        toPatrol: true, lastSeen: null, yaw: 0, hp: maxHp, maxHp,
        alive: true, deathAnim: 0, flashTimer: 0, gunRecoil: 0, hitFlinch: 0,
        state: 'PATROL', stateTimer: 0,
        reactTimer: 0.45 + Math.random() * 0.4,
        fireCd: 0.7 + Math.random() * 0.5,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        walkPhase: idx * 1.3,
        dmg: isCommander ? 16 : (isHeavy ? 14 : (9 + Math.min(4, Math.floor(f / 14))))
      });
    });
  }

  function clearFloorEnemies(f) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].floor === f) {
        scene.remove(enemies[i].mesh.group);
        enemies.splice(i, 1);
      }
    }
    spawnedFloors.delete(f);
    clearedFloors.delete(f);
  }

  function countAliveOnFloor(f) {
    let n = 0;
    for (let i = 0; i < enemies.length; i++) if (enemies[i].alive && enemies[i].floor === f) n++;
    return n;
  }

  function getEnemiesOnFloor(f) { return enemies.filter((e) => e.alive && e.floor === f); }

  function getRadarBlips(f, px, pz) {
    const out = [];
    teammates.forEach((t) => {
      if (t.alive) out.push({ x: t.pos.x, z: t.pos.z, kind: 'ally' });
    });
    enemies.forEach((e) => {
      if (!e.alive || e.floor !== f) return;
      const d = Math.hypot(e.pos.x - px, e.pos.z - pz);
      if (e.state === 'COMBAT' || e.state === 'ALERT' || d < 14 || e.isCommander) {
        out.push({ x: e.pos.x, z: e.pos.z, kind: e.isCommander ? 'boss' : 'enemy' });
      }
    });
    return out;
  }

  function getTeammateStatus() {
    return teammates.map((t) => ({ name: t.name, hp: t.hp, maxHp: t.maxHp, alive: t.alive, state: t.state }));
  }

  function getAliveTeammateCount() { return teammates.filter((t) => t.alive).length; }

  function reviveDownedOnNewFloor() {
    teammates.forEach((t) => {
      if (!t.alive) {
        t.alive = true;
        t.hp = Math.round(t.maxHp * 0.65);
        t.mesh.group.rotation.set(0, t.yaw, 0);
      } else {
        t.hp = Math.min(t.maxHp, t.hp + 15);
      }
    });
  }

  function raycastEnemies(origin, dir, maxDist, playerFloor) {
    let bestT = maxDist, bestEnemy = null, isHead = false;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.floor !== playerFloor) continue;
      const ex = e.pos.x, ez = e.pos.z;
      const dx = ex - origin.x, dz = ez - origin.z;
      const horizLen2 = dir.x * dir.x + dir.z * dir.z;
      if (horizLen2 < 0.0001) continue;
      const proj = (dx * dir.x + dz * dir.z) / horizLen2;
      if (proj < 0 || proj > bestT) continue;
      const hx = origin.x + dir.x * proj;
      const hy = origin.y + dir.y * proj;
      const hz = origin.z + dir.z * proj;
      const rDist = Math.hypot(hx - ex, hz - ez);
      const topY = e.pos.y + (e.isCommander ? 2.16 : (e.isHeavy ? 2.04 : 1.88));
      const rad = e.isHeavy ? 0.5 : 0.44;
      if (rDist <= rad && hy >= e.pos.y + 0.05 && hy <= topY) {
        bestT = proj;
        bestEnemy = e;
        isHead = hy >= e.pos.y + (e.isCommander ? 1.72 : (e.isHeavy ? 1.62 : 1.48));
      }
    }
    if (!bestEnemy) return null;
    return { enemy: bestEnemy, dist: bestT, point: origin.clone().addScaledVector(dir, bestT), headshot: isHead };
  }

  function damageEnemy(e, amount, srcPos) {
    if (!e || !e.alive) return false;
    e.hp -= amount;
    e.hitFlinch = 1.0;
    e.mesh.hpBg.visible = true;
    e.mesh.hpFill.visible = true;
    const ratio = Math.max(0, e.hp / e.maxHp);
    e.mesh.hpFill.scale.x = Math.max(0.01, ratio);

    if (e.state === 'IDLE' || e.state === 'PATROL' || e.state === 'RETURN') {
      e.state = 'ALERT';
      e.stateTimer = 4.0;
      if (srcPos) e.lastSeen = srcPos.clone();
    }

    if (e.hp <= 0) {
      e.alive = false;
      e.deathAnim = 1.0;
      e.mesh.hpBg.visible = false;
      e.mesh.hpFill.visible = false;
      e.mesh.mFlash.visible = false;
      if (e.mesh.laser) e.mesh.laser.visible = false;
      if (countAliveOnFloor(e.floor) === 0 && !clearedFloors.has(e.floor)) {
        clearedFloors.add(e.floor);
        if (onFloorClearedCb) onFloorClearedCb(e.floor);
      }
      return true;
    }
    return false;
  }

  function applyExplosionDamage(pos, radius, maxDmg, playerObj, onPlayerDmg) {
    const W = window.BreachWorld;
    const fl = W.detectFloor(pos.y, pos.z);
    let kills = 0;
    enemies.forEach((e) => {
      if (!e.alive || e.floor !== fl) return;
      const dist = e.pos.distanceTo(pos);
      if (dist <= radius && W.hasLineOfSight(pos.x, pos.y + 0.35, pos.z, e.pos.x, e.pos.y + 1.1, e.pos.z, false)) {
        const dmg = Math.round(maxDmg * (1 - dist / radius));
        if (damageEnemy(e, dmg, pos)) kills++;
      }
    });
    const pDist = Math.hypot(playerObj.pos.x - pos.x, playerObj.pos.y - pos.y, playerObj.pos.z - pos.z);
    if (pDist <= radius * 0.85 && playerObj.floor === fl) {
      if (W.hasLineOfSight(pos.x, pos.y + 0.35, pos.z, playerObj.pos.x, playerObj.pos.y + 1.0, playerObj.pos.z, false)) {
        const pd = Math.round(maxDmg * 0.45 * (1 - pDist / (radius * 0.85)));
        if (pd > 0 && onPlayerDmg) onPlayerDmg(pd, pos);
      }
    }
    return kills;
  }

  function alertSound(x, z, floor, radius) {
    enemies.forEach((e) => {
      if (!e.alive || e.floor !== floor) return;
      if (Math.hypot(e.pos.x - x, e.pos.z - z) <= radius && (e.state === 'IDLE' || e.state === 'PATROL' || e.state === 'RETURN')) {
        e.state = 'ALERT';
        e.lastSeen = new THREE.Vector3(x, e.pos.y, z);
        e.stateTimer = 5.5;
        e.reactTimer = 0.35;
      }
    });
  }

  function steerToward(agent, tx, tz, speed, dt, cols, otherAgents) {
    const dx = tx - agent.pos.x, dz = tz - agent.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) return 0;

    let dirX = dx / dist, dirZ = dz / dist;
    for (let i = 0; i < otherAgents.length; i++) {
      const o = otherAgents[i];
      if (!o.alive || o === agent) continue;
      const ox = agent.pos.x - o.pos.x, oz = agent.pos.z - o.pos.z;
      const od = Math.hypot(ox, oz);
      if (od > 0.01 && od < 1.15) {
        const push = (1.15 - od) * 0.9;
        dirX += (ox / od) * push;
        dirZ += (oz / od) * push;
      }
    }
    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len; dirZ /= len;

    const prevX = agent.pos.x, prevZ = agent.pos.z;
    agent.pos.x += dirX * speed * dt;
    agent.pos.z += dirZ * speed * dt;
    window.BreachWorld.resolveCircleAABB(agent.pos, 0.38, 1.75, cols);

    const moved = Math.hypot(agent.pos.x - prevX, agent.pos.z - prevZ);
    if (moved < speed * dt * 0.25) {
      agent.pos.x += -dirZ * speed * dt * 0.7;
      agent.pos.z += dirX * speed * dt * 0.7;
      window.BreachWorld.resolveCircleAABB(agent.pos, 0.38, 1.75, cols);
    }

    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - agent.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    agent.yaw += diff * Math.min(1, dt * 8.5);
    return moved;
  }

  function animateOperator(agent, moved, dt) {
    const m = agent.mesh;
    const isCombat = agent.state === 'COMBAT' || agent.state === 'ENGAGE' || agent.state === 'ALERT';
    const spd = moved / Math.max(0.008, dt);

    if (moved > 0.004) {
      agent.walkPhase += dt * Math.max(5.5, Math.min(12.5, spd * 3.5));
      const amp = Math.min(0.58, 0.24 + spd * 0.11);
      const sw = Math.sin(agent.walkPhase) * amp;
      m.legL.hip.rotation.x = sw;
      m.legR.hip.rotation.x = -sw;
      m.legL.knee.rotation.x = Math.max(0, -Math.sin(agent.walkPhase - 0.55) * 0.68);
      m.legR.knee.rotation.x = Math.max(0, Math.sin(agent.walkPhase - 0.55) * 0.68);
      m.upper.position.y = 0.96 + Math.abs(Math.cos(agent.walkPhase)) * 0.042;
      m.upper.rotation.y = Math.sin(agent.walkPhase) * 0.06;
    } else {
      m.legL.hip.rotation.x *= 0.84;
      m.legR.hip.rotation.x *= 0.84;
      m.legL.knee.rotation.x *= 0.84;
      m.legR.knee.rotation.x *= 0.84;
      m.upper.position.y = 0.96 + Math.sin(globalTime * 2.2 + agent.walkPhase) * 0.015;
      m.upper.rotation.y *= 0.86;
    }

    if (agent.gunRecoil > 0) agent.gunRecoil = Math.max(0, agent.gunRecoil - dt * 8.5);
    if (agent.hitFlinch > 0) agent.hitFlinch = Math.max(0, agent.hitFlinch - dt * 6.5);

    const lean = isCombat ? 0.12 : 0.03;
    m.upper.rotation.x = lean - agent.hitFlinch * 0.28 - agent.gunRecoil * 0.085;
    m.upper.rotation.z = agent.hitFlinch * 0.09;
    m.gunGroup.position.z = 0.25 - agent.gunRecoil * 0.07;
    m.gunGroup.rotation.x = -agent.gunRecoil * 0.14;

    if (m.headGroup) {
      // Head counter-stabilizes against body lean + slight tactical scan when idle
      m.headGroup.rotation.x = -lean * 0.6;
      m.headGroup.rotation.y = isCombat ? 0 : Math.sin(globalTime * 0.8 + agent.walkPhase) * 0.18;
    }

    if (m.plate && m.plate.material) {
      m.plate.material.emissive.setHex(agent.hitFlinch > 0.32 ? 0x992424 : 0x000000);
    }

    if (agent.flashTimer > 0) {
      agent.flashTimer -= dt;
      m.mFlash.visible = agent.flashTimer > 0;
      m.mFlash.rotation.z = Math.random() * Math.PI;
    }
    m.group.position.copy(agent.pos);
    m.group.rotation.y = agent.yaw;
  }

  function update(dt, playerObj, cameraPos, onPlayerDamaged) {
    globalTime += dt;
    const W = window.BreachWorld;
    const pFloor = playerObj.floor;
    const pInBuilding = playerObj.inBuilding;
    const pEyeY = playerObj.pos.y + (playerObj.crouching ? 1.05 : 1.55);

    if (pFloor >= 1) {
      spawnFloorEnemies(pFloor);
      if (pFloor + 1 <= W.MAX_FLOOR) spawnFloorEnemies(pFloor + 1);
    }

    combatTokens = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].alive && enemies[i].state === 'COMBAT' && enemies[i].floor === pFloor) combatTokens++;
    }

    const cols = W.getAllColliders(playerObj.pos.y);

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e.alive) {
        if (e.deathAnim > 0) {
          e.deathAnim = Math.max(0, e.deathAnim - dt * 2.1);
          const p = 1 - e.deathAnim;
          const ease = p * p;
          e.mesh.group.rotation.x = -ease * (Math.PI / 2 - 0.14);
          e.mesh.group.rotation.z = ease * 0.2 * (i % 2 === 0 ? 1 : -1);
          e.mesh.legL.hip.rotation.x = p * 0.35;
          e.mesh.legL.knee.rotation.x = p * 0.72;
          e.mesh.legR.knee.rotation.x = p * 0.45;
          e.mesh.group.position.y = e.pos.y + e.deathAnim * 0.16;
        }
        continue;
      }

      if (e.mesh.hpBg.visible) {
        e.mesh.hpBg.lookAt(cameraPos);
        e.mesh.hpFill.lookAt(cameraPos);
      }

      if (e.floor !== pFloor || !pInBuilding) {
        e.mesh.group.visible = Math.abs(e.floor - pFloor) <= 1;
        if (e.mesh.laser) e.mesh.laser.visible = false;
        continue;
      }
      e.mesh.group.visible = true;

      const eEyeY = e.pos.y + 1.52;
      const distToP = Math.hypot(playerObj.pos.x - e.pos.x, playerObj.pos.z - e.pos.z);
      const canSeePlayer = distToP < 34 && W.hasLineOfSight(e.pos.x, eEyeY, e.pos.z, playerObj.pos.x, pEyeY, playerObj.pos.z, true);
      let moved = 0;

      if (canSeePlayer) {
        e.lastSeen = playerObj.pos.clone();
        if (e.state === 'PATROL' || e.state === 'IDLE' || e.state === 'RETURN') {
          e.state = 'ALERT';
          e.reactTimer = 0.45 + Math.random() * 0.35;
          e.stateTimer = 4.0;
        }
      }

      if (e.mesh.laser) e.mesh.laser.visible = (e.state === 'COMBAT' || e.state === 'ALERT') && canSeePlayer;

      if (e.state === 'PATROL') {
        const target = e.toPatrol ? e.patrolTarget : e.homePos;
        if (Math.hypot(target.x - e.pos.x, target.z - e.pos.z) < 0.7) {
          e.toPatrol = !e.toPatrol;
          e.state = 'IDLE';
          e.stateTimer = 1.6 + Math.random() * 2.0;
        } else {
          moved = steerToward(e, target.x, target.z, 1.55, dt, cols, enemies);
        }
      } else if (e.state === 'IDLE') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) e.state = 'PATROL';
      } else if (e.state === 'ALERT') {
        e.reactTimer -= dt;
        e.stateTimer -= dt;
        const look = e.lastSeen || playerObj.pos;
        e.yaw = Math.atan2(look.x - e.pos.x, look.z - e.pos.z);
        if (canSeePlayer && e.reactTimer <= 0 && combatTokens < 3) {
          e.state = 'COMBAT';
          combatTokens++;
        } else if (e.reactTimer <= 0 && !canSeePlayer && e.lastSeen) {
          e.state = 'SEARCH';
          e.stateTimer = 5.0;
        } else if (e.stateTimer <= 0) {
          e.state = 'RETURN';
        }
      } else if (e.state === 'COMBAT') {
        if (!canSeePlayer) {
          e.state = 'SEARCH';
          e.stateTimer = 5.5;
        } else {
          const tx = playerObj.pos.x - e.pos.x;
          const tz = playerObj.pos.z - e.pos.z;
          const td = Math.hypot(tx, tz) || 1;
          e.yaw = Math.atan2(tx, tz);

          if (td > 11.5) {
            moved = steerToward(e, playerObj.pos.x, playerObj.pos.z, 2.35, dt, cols, enemies);
          } else {
            const sx = (-tz / td) * e.strafeDir;
            const sz = (tx / td) * e.strafeDir;
            if (Math.random() < dt * 0.45) e.strafeDir = -e.strafeDir;
            moved = steerToward(e, e.pos.x + sx * 2.5, e.pos.z + sz * 2.5, 1.5, dt, cols, enemies);
          }

          e.fireCd -= dt;
          if (e.fireCd <= 0) {
            e.fireCd = (e.isHeavy ? 0.56 : 0.72) + Math.random() * 0.48;
            e.flashTimer = 0.06;
            e.gunRecoil = 1.0;
            e.mesh.mFlash.visible = true;
            window.BreachAudio.playShot('ai', Math.max(0.25, 1 - distToP / 32), true);

            const from = new THREE.Vector3(e.pos.x, e.pos.y + 1.38, e.pos.z);
            let targetTeam = null;
            if (Math.random() < 0.25) {
              targetTeam = teammates.find((tm) => tm.alive && tm.floor === e.floor &&
                W.hasLineOfSight(e.pos.x, eEyeY, e.pos.z, tm.pos.x, tm.pos.y + 1.2, tm.pos.z, true));
            }
            if (targetTeam) {
              const hitRoll = Math.random() < 0.55;
              const to = targetTeam.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.2, (Math.random() - 0.5) * 0.6));
              window.BreachWeapons.spawnTracer(from, to, 0xff6e6e);
              if (hitRoll) {
                targetTeam.hp -= e.dmg;
                targetTeam.hitFlinch = 1.0;
                if (targetTeam.hp <= 0) {
                  targetTeam.hp = 0;
                  targetTeam.alive = false;
                  targetTeam.state = 'DOWN';
                  targetTeam.mesh.group.rotation.x = -Math.PI / 2 + 0.15;
                }
              }
            } else {
              const hitChance = Math.max(0.26, 0.72 - distToP * 0.015) * (playerObj.crouching ? 0.75 : 1.0);
              const hitRoll = Math.random() < hitChance;
              const aimPt = new THREE.Vector3(playerObj.pos.x + (hitRoll ? 0 : (Math.random() - 0.5) * 1.4), pEyeY - 0.15, playerObj.pos.z + (hitRoll ? 0 : (Math.random() - 0.5) * 1.4));
              window.BreachWeapons.spawnTracer(from, aimPt, 0xff6e6e);
              if (hitRoll && onPlayerDamaged) onPlayerDamaged(e.dmg, e.pos);
            }
          }
        }
      } else if (e.state === 'SEARCH') {
        e.stateTimer -= dt;
        if (e.lastSeen) {
          moved = steerToward(e, e.lastSeen.x, e.lastSeen.z, 2.1, dt, cols, enemies);
          if (Math.hypot(e.lastSeen.x - e.pos.x, e.lastSeen.z - e.pos.z) < 1.2) e.yaw += dt * 1.6;
        }
        if (e.stateTimer <= 0) e.state = 'RETURN';
      } else if (e.state === 'RETURN') {
        moved = steerToward(e, e.homePos.x, e.homePos.z, 1.5, dt, cols, enemies);
        if (Math.hypot(e.homePos.x - e.pos.x, e.homePos.z - e.pos.z) < 0.8) e.state = 'PATROL';
      }

      animateOperator(e, moved, dt);
    }

    // --- 3 ALLIED TEAMMATES ---
    const formOffsets = [
      { rx: -2.0, rz: 2.0 },
      { rx: 2.0, rz: 2.0 },
      { rx: 0.0, rz: 3.1 }
    ];
    const cosY = Math.cos(playerObj.yaw), sinY = Math.sin(playerObj.yaw);

    teammates.forEach((t, idx) => {
      if (!t.alive) return;
      const off = formOffsets[idx];
      let targetX = playerObj.pos.x + off.rx * cosY + off.rz * sinY;
      let targetZ = playerObj.pos.z - off.rx * sinY + off.rz * cosY;

      if (t.floor < pFloor) {
        if (t.pos.z > W.STAIR_Z_ENTRY + 0.3 && Math.abs(t.pos.x - (-2.4)) > 1.2) {
          targetX = -2.4; targetZ = W.STAIR_Z_ENTRY + 0.6;
        } else if (t.pos.z > W.STAIR_Z_MID + 0.4 && t.pos.x < 0) {
          targetX = -2.4; targetZ = W.STAIR_Z_MID - 0.8;
        } else if (t.pos.x < 1.8) {
          targetX = 2.4; targetZ = W.STAIR_Z_MID - 0.8;
        } else {
          targetX = 2.4; targetZ = W.STAIR_Z_ENTRY + 1.2;
        }
      } else if (t.floor > pFloor) {
        targetX = 2.4; targetZ = W.STAIR_Z_MID - 0.6;
      }

      const distP = Math.hypot(playerObj.pos.x - t.pos.x, playerObj.pos.z - t.pos.z);
      let moved = 0;

      if (Math.abs(pFloor - t.floor) >= 2 || distP > 24) {
        t.stuckTimer += dt;
        if (t.stuckTimer > 4.5) {
          const fl = W.floorBaseY(pFloor);
          t.pos.set(playerObj.pos.x + (idx - 1) * 1.1, fl, Math.min(W.HALF_D - 1, playerObj.pos.z + 2.2));
          t.floor = pFloor;
          t.stuckTimer = 0;
        }
      } else {
        t.stuckTimer = 0;
      }

      let targetEnemy = null;
      if (pInBuilding && t.floor === pFloor) {
        let bestD = 26;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive || e.floor !== t.floor) continue;
          const d = Math.hypot(e.pos.x - t.pos.x, e.pos.z - t.pos.z);
          if (d < bestD && W.hasLineOfSight(t.pos.x, t.pos.y + 1.45, t.pos.z, e.pos.x, e.pos.y + 1.25, e.pos.z, true)) {
            bestD = d;
            targetEnemy = e;
          }
        }
      }

      if (targetEnemy) {
        t.state = 'ENGAGE';
        t.yaw = Math.atan2(targetEnemy.pos.x - t.pos.x, targetEnemy.pos.z - t.pos.z);
        t.fireCd -= dt;
        if (t.fireCd <= 0) {
          t.fireCd = 0.78 + Math.random() * 0.45;
          t.flashTimer = 0.055;
          t.gunRecoil = 1.0;
          t.mesh.mFlash.visible = true;
          const from = new THREE.Vector3(t.pos.x, t.pos.y + 1.35, t.pos.z);
          const to = new THREE.Vector3(targetEnemy.pos.x, targetEnemy.pos.y + 1.2, targetEnemy.pos.z);
          window.BreachWeapons.spawnTracer(from, to, 0x7dd3fc);
          window.BreachAudio.playShot('mp7', 0.25, true);
          if (Math.random() < 0.62) damageEnemy(targetEnemy, 4, t.pos);
        }
        if (distP > 7.0) {
          moved = steerToward(t, targetX, targetZ, 3.3, dt, cols, teammates.concat([{ alive: true, pos: playerObj.pos }]));
        }
      } else {
        t.state = 'FOLLOW';
        const dGoal = Math.hypot(targetX - t.pos.x, targetZ - t.pos.z);
        if (dGoal > 1.25) {
          const sp = distP > 8 ? 4.4 : 2.95;
          moved = steerToward(t, targetX, targetZ, sp, dt, cols, teammates.concat([{ alive: true, pos: playerObj.pos }]));
        } else {
          t.yaw = playerObj.yaw + Math.PI;
        }
      }

      const surf = W.sampleFloorY(t.pos.x, t.pos.z, t.pos.y);
      t.pos.y += (surf.y - t.pos.y) * Math.min(1, dt * 12);
      t.floor = W.detectFloor(t.pos.y, t.pos.z);
      animateOperator(t, moved, dt);
    });
  }

  return {
    init, reset, clearAll, positionSquadAt, spawnFloorEnemies, clearFloorEnemies,
    countAliveOnFloor, getEnemiesOnFloor, getRadarBlips, getTeammateStatus,
    getAliveTeammateCount, reviveDownedOnNewFloor, raycastEnemies, damageEnemy,
    applyExplosionDamage, alertSound, update
  };
})();
