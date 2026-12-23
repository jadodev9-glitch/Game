/* First-Person Weapons — Sculpted Firearms, Tactical Gloved Hands, 3D Tracers, Laser & Flashlight */
window.BreachWeapons = (function () {
  const DEFS = [
    {
      id: 'm4', name: 'M4A1-S CARBINE', short: 'M4',
      magSize: 30, startReserve: 150, maxReserve: 210, dmg: 28, rpm: 620,
      reloadTime: 1.75, spread: 0.011, recoilPitch: 0.021, recoilYaw: 0.008,
      auto: true, range: 95, adsFov: 50,
      adsOffset: { x: 0, y: -0.094, z: -0.32 }, muzzleZ: -0.86, suppressed: true
    },
    {
      id: 'mp7', name: 'MP7-X SMG', short: 'MP7',
      magSize: 40, startReserve: 200, maxReserve: 280, dmg: 19, rpm: 880,
      reloadTime: 1.4, spread: 0.018, recoilPitch: 0.015, recoilYaw: 0.011,
      auto: true, range: 65, adsFov: 55,
      adsOffset: { x: 0, y: -0.092, z: -0.31 }, muzzleZ: -0.58, suppressed: true
    },
    {
      id: 'mk14', name: 'MK-14 EBR', short: 'EBR',
      magSize: 12, startReserve: 60, maxReserve: 96, dmg: 68, rpm: 240,
      reloadTime: 2.15, spread: 0.004, recoilPitch: 0.046, recoilYaw: 0.010,
      auto: false, range: 130, adsFov: 34,
      adsOffset: { x: 0, y: -0.096, z: -0.28 }, muzzleZ: -0.95, suppressed: false
    }
  ];

  let scene = null;
  let camera = null;
  let vmRoot = null;
  let weaponObjs = [];
  let muzzleLight = null;
  let muzzleGroup = null;
  let muzzleJet = null;
  let muzzleTimer = 0;
  let tacLight = null;
  let tacTarget = null;
  let laserDot = null;
  let laserLine = null;
  let dynLightsAllowed = true;

  let curIndex = 0;
  let ammo = [];
  let fireCooldown = 0;
  let reloading = false;
  let reloadTimer = 0;
  let reloadStage = 0;
  let switchTimer = 0;
  let pendingSwitch = -1;
  let recoilKick = 0;
  let boltKick = 0;
  let barrelHeat = 0;
  let bobPhase = 0;
  let breathPhase = 0;
  let adsLerp = 0;
  let sprintLerp = 0;
  let swayLagX = 0;
  let swayLagY = 0;
  let grenades = 3;
  let smokes = 2;
  let grenadeCooldown = 0;
  let baseFovPref = 70;
  let swayScalePref = 1.0;

  let particles = [];
  let casings = [];
  let tracers = [];
  let decals = [];
  let thrown = [];

  const MAX_DECALS = 44;
  const decalGeo = new THREE.CircleGeometry(0.062, 10);
  const decalMat = new THREE.MeshBasicMaterial({
    color: 0x0b0e12, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false
  });
  const decalRingGeo = new THREE.RingGeometry(0.055, 0.09, 10);
  const decalRingMat = new THREE.MeshBasicMaterial({
    color: 0x454a52, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false
  });

  const shellGeo = new THREE.CylinderGeometry(0.0068, 0.0076, 0.046, 8);
  shellGeo.rotateX(Math.PI / 2);
  const shellNeckGeo = new THREE.CylinderGeometry(0.0046, 0.0068, 0.014, 8);
  shellNeckGeo.rotateX(Math.PI / 2);
  shellNeckGeo.translate(0, 0, -0.028);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xe3ba52, roughness: 0.22, metalness: 0.96 });

  const tracerGeo = new THREE.CylinderGeometry(0.0085, 0.0045, 1.0, 6);
  tracerGeo.rotateX(Math.PI / 2);

  function mat(color, rough = 0.4, metal = 0.7, map = null, bump = null) {
    const o = { color, roughness: rough, metalness: metal };
    if (map) o.map = map;
    if (bump) { o.bumpMap = bump; o.bumpScale = 0.008; }
    return new THREE.MeshStandardMaterial(o);
  }

  function addPart(parent, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  }

  function cylZ(rt, rb, len, seg = 14) {
    const g = new THREE.CylinderGeometry(rt, rb, len, seg);
    g.rotateX(Math.PI / 2);
    return g;
  }

  function cylX(rt, rb, len, seg = 10) {
    const g = new THREE.CylinderGeometry(rt, rb, len, seg);
    g.rotateZ(Math.PI / 2);
    return g;
  }

  // Build sculpted curved PMAG / box magazine using ExtrudeGeometry
  function makeCurvedMagGeo(w, len, depth, curve) {
    const sh = new THREE.Shape();
    sh.moveTo(-depth * 0.5, 0);
    sh.lineTo(depth * 0.5, 0);
    sh.quadraticCurveTo(depth * 0.5 + curve * 0.55, -len * 0.5, depth * 0.5 + curve, -len);
    sh.lineTo(-depth * 0.5 + curve, -len);
    sh.quadraticCurveTo(-depth * 0.5 + curve * 0.55, -len * 0.5, -depth * 0.5, 0);
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: w, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 2
    });
    geo.translate(0, 0, -w * 0.5);
    geo.rotateY(Math.PI / 2); // Curve bends forward (-Z)
    return geo;
  }

  // Build beveled ergonomic pistol grip
  function makePistolGripGeo() {
    const sh = new THREE.Shape();
    sh.moveTo(-0.022, 0);
    sh.lineTo(0.02, 0);
    sh.lineTo(0.036, -0.095);
    sh.lineTo(0.026, -0.106);
    sh.lineTo(-0.012, -0.106);
    sh.lineTo(-0.022, -0.045);
    sh.quadraticCurveTo(-0.028, -0.02, -0.022, 0);
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: 0.032, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2
    });
    geo.translate(0, 0, -0.016);
    geo.rotateY(Math.PI / 2);
    return geo;
  }

  // Build realistic sculpted glove hand with curled fingers, knuckle guard & thumb
  function buildGlovedHand(isLeft, gloveMat, knuckleMat, skinHintMat, sleeveMat, cuffMat, watchFaceMat) {
    const hand = new THREE.Group();
    // Palm core (rounded box-like cylinder combo)
    addPart(hand, new THREE.BoxGeometry(0.056, 0.042, 0.072), gloveMat, 0, 0, 0);
    addPart(hand, cylZ(0.022, 0.02, 0.068, 10), gloveMat, isLeft ? -0.018 : 0.018, 0.002, 0);
    // Molded carbon-fiber knuckle plate
    addPart(hand, new THREE.BoxGeometry(0.062, 0.012, 0.022), knuckleMat, 0, 0.022, -0.012);
    for (let k = -1.5; k <= 1.5; k += 1) {
      addPart(hand, new THREE.SphereGeometry(0.0068, 7, 7), knuckleMat, k * 0.013, 0.024, -0.012);
    }
    // 4 curled articulated fingers gripping around the firearm
    for (let i = 0; i < 4; i++) {
      const fz = -0.034 + i * 0.017;
      const side = isLeft ? 1 : -1;
      const seg1 = addPart(hand, cylX(0.0078, 0.0075, 0.034, 7), gloveMat, side * 0.028, 0.015, fz);
      seg1.rotation.z = side * 0.65;
      const seg2 = addPart(hand, cylX(0.007, 0.0065, 0.028, 7), gloveMat, side * 0.038, 0.034, fz);
      seg2.rotation.z = side * 1.4;
    }
    // Sculpted thumb wrapping forward
    const thumbSide = isLeft ? -1 : 1;
    const t1 = addPart(hand, cylZ(0.009, 0.0085, 0.042, 8), gloveMat, thumbSide * 0.026, 0.018, -0.034);
    t1.rotation.set(0.32, thumbSide * 0.25, 0);
    // Wrist strap + neoprene cuff + subtle skin seam
    addPart(hand, cylZ(0.028, 0.029, 0.024, 12), cuffMat, 0, -0.006, 0.042);
    addPart(hand, cylZ(0.029, 0.031, 0.01, 12), knuckleMat, 0, -0.004, 0.034);
    if (isLeft && watchFaceMat) {
      // Tactical field watch on left wrist
      addPart(hand, new THREE.BoxGeometry(0.03, 0.014, 0.028), cuffMat, -0.022, 0.02, 0.046, 0, 0, 0.45);
      addPart(hand, new THREE.PlaneGeometry(0.022, 0.02), watchFaceMat, -0.024, 0.028, 0.046, -Math.PI / 2, 0, 0.45);
    }
    // Rounded forearm sleeve
    const arm = addPart(hand, cylZ(0.032, 0.042, 0.34, 12), sleeveMat, isLeft ? -0.068 : 0.062, -0.088, 0.175);
    arm.rotation.set(0.42, isLeft ? 0.42 : -0.34, 0);
    return hand;
  }

  function buildWeaponModel(def) {
    const g = new THREE.Group();
    const gunTex = window.BreachTextures ? window.BreachTextures.get('gunMetal') : null;
    const metalTex = window.BreachTextures && window.BreachTextures.get('brushedMetal')
      ? window.BreachTextures.get('brushedMetal') : gunTex;

    const receiverMat = mat(0x232a34, 0.38, 0.78, gunTex);
    const fdeMat = mat(0x5d5342, 0.56, 0.28, gunTex); // Subtle tactical flat-dark-earth accent
    const steelMat = mat(0x526070, 0.24, 0.92, metalTex);
    const chromeMat = mat(0x9aa8b8, 0.16, 0.96);
    const polymerMat = mat(0x181c22, 0.68, 0.14);
    const rubberMat = mat(0x121519, 0.88, 0.05);
    const goldMat = mat(0xcfa93c, 0.28, 0.92);
    const boreMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
    const gloveMat = mat(0x20252c, 0.82, 0.08);
    const knuckleMat = mat(0x3a424d, 0.36, 0.55);
    const cuffMat = mat(0x15191f, 0.65, 0.25);
    const sleeveMat = mat(0x1d2836, 0.92, 0.04);
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x76b8ec, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.95, side: THREE.DoubleSide
    });
    const reticleRed = new THREE.MeshBasicMaterial({ color: 0xff453a, side: THREE.DoubleSide });
    const reticleGold = new THREE.MeshBasicMaterial({ color: 0xf7d560, side: THREE.DoubleSide });
    const watchFaceMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    let magMesh = null;
    let boltMesh = null;
    const leftHandPivot = new THREE.Group();

    if (def.id === 'm4') {
      // Lower & Upper forged receiver
      addPart(g, new THREE.BoxGeometry(0.058, 0.056, 0.24), receiverMat, 0, -0.008, -0.06);
      addPart(g, new THREE.BoxGeometry(0.056, 0.042, 0.25), receiverMat, 0, 0.032, -0.06);
      // Angled brass deflector & forward assist plunger
      addPart(g, new THREE.BoxGeometry(0.016, 0.022, 0.026), receiverMat, 0.034, 0.032, 0.01, 0, 0.4, 0);
      addPart(g, cylZ(0.008, 0.009, 0.03, 10), steelMat, 0.036, 0.026, 0.042, 0, -0.25, 0);
      // Recessed ejection port with gleaming chrome bolt carrier inside
      addPart(g, new THREE.BoxGeometry(0.006, 0.018, 0.068), boreMat, 0.029, 0.03, -0.048);
      boltMesh = addPart(g, new THREE.BoxGeometry(0.012, 0.015, 0.058), chromeMat, 0.026, 0.03, -0.05);
      // Ambi charging handle T-latch at rear of upper
      addPart(g, new THREE.BoxGeometry(0.044, 0.01, 0.016), steelMat, 0, 0.052, 0.066);
      // Flared magazine well + trigger guard + curved trigger
      addPart(g, new THREE.BoxGeometry(0.054, 0.038, 0.072), receiverMat, 0, -0.036, -0.105);
      addPart(g, new THREE.BoxGeometry(0.012, 0.006, 0.056), polymerMat, 0, -0.052, -0.015);
      addPart(g, new THREE.BoxGeometry(0.006, 0.024, 0.008), steelMat, 0, -0.036, -0.004, 0.35, 0, 0);
      // Fire selector & takedown pins
      addPart(g, cylX(0.0055, 0.0055, 0.066, 8), steelMat, 0, 0.002, 0.01);
      addPart(g, cylX(0.005, 0.005, 0.064, 8), steelMat, 0, -0.012, -0.155);
      // Ergonomic pistol grip
      addPart(g, makePistolGripGeo(), polymerMat, 0, -0.026, 0.036);
      // Curved ribbed PMAG magazine
      magMesh = new THREE.Group();
      magMesh.position.set(0, -0.042, -0.108);
      addPart(magMesh, makeCurvedMagGeo(0.032, 0.165, 0.058, 0.032), polymerMat, 0, 0, 0);
      for (let r = 0; r < 4; r++) {
        addPart(magMesh, new THREE.BoxGeometry(0.038, 0.006, 0.048), rubberMat, 0, -0.03 - r * 0.028, 0.006 + r * 0.006);
      }
      g.add(magMesh);
      // Top full-length Picatinny rail with crisp teeth
      addPart(g, new THREE.BoxGeometry(0.038, 0.012, 0.56), steelMat, 0, 0.056, -0.21);
      for (let rz = -0.47; rz <= 0.05; rz += 0.026) {
        addPart(g, new THREE.BoxGeometry(0.04, 0.007, 0.011), receiverMat, 0, 0.063, rz);
      }
      // Sculpted octagonal M-LOK free-float handguard with heat vents
      addPart(g, cylZ(0.032, 0.034, 0.34, 8), receiverMat, 0, 0.022, -0.355);
      for (let vz = -0.24; vz >= -0.48; vz -= 0.055) {
        addPart(g, new THREE.BoxGeometry(0.068, 0.012, 0.032), boreMat, 0, 0.022, vz);
        addPart(g, new THREE.BoxGeometry(0.014, 0.018, 0.028), fdeMat, 0, -0.006, vz);
      }
      // Gold tactical serial stripe along receiver
      addPart(g, new THREE.BoxGeometry(0.06, 0.005, 0.14), goldMat, 0, 0.016, -0.05);
      // Angled foregrip under handguard
      const afg = addPart(g, new THREE.BoxGeometry(0.028, 0.036, 0.092), polymerMat, 0, -0.024, -0.33, 0.28, 0, 0);
      addPart(g, new THREE.BoxGeometry(0.03, 0.012, 0.04), fdeMat, 0, -0.016, -0.365);
      // Precision barrel + gas block + ribbed SOCOM suppressor + dark bore cap
      addPart(g, cylZ(0.011, 0.012, 0.26, 12), steelMat, 0, 0.022, -0.56);
      addPart(g, new THREE.BoxGeometry(0.018, 0.026, 0.028), steelMat, 0, 0.03, -0.50);
      addPart(g, cylZ(0.022, 0.022, 0.22, 16), polymerMat, 0, 0.022, -0.745);
      addPart(g, cylZ(0.0235, 0.0235, 0.028, 16), receiverMat, 0, 0.022, -0.655);
      addPart(g, cylZ(0.0235, 0.0235, 0.018, 16), goldMat, 0, 0.022, -0.825);
      addPart(g, new THREE.CircleGeometry(0.011, 12), boreMat, 0, 0.022, -0.856, Math.PI, 0, 0);
      // PEQ-15 tactical laser box on right rail + green emitter lens
      addPart(g, new THREE.BoxGeometry(0.026, 0.022, 0.072), fdeMat, 0.042, 0.032, -0.40);
      addPart(g, new THREE.CircleGeometry(0.0055, 8), new THREE.MeshBasicMaterial({ color: 0x3fbf7f }), 0.042, 0.032, -0.437, 0, Math.PI, 0);
      // Tactical weapon light on left rail
      addPart(g, cylZ(0.013, 0.014, 0.085, 12), polymerMat, -0.042, 0.024, -0.44);
      addPart(g, new THREE.CircleGeometry(0.01, 10), new THREE.MeshBasicMaterial({ color: 0xfff3d4 }), -0.042, 0.024, -0.483, 0, Math.PI, 0);
      // EOTech holographic sight with arched hood, tinted lens & glowing ring+dot reticle
      addPart(g, new THREE.BoxGeometry(0.052, 0.018, 0.086), receiverMat, 0, 0.072, -0.05);
      addPart(g, new THREE.BoxGeometry(0.007, 0.044, 0.076), polymerMat, -0.024, 0.094, -0.05);
      addPart(g, new THREE.BoxGeometry(0.007, 0.044, 0.076), polymerMat, 0.024, 0.094, -0.05);
      addPart(g, new THREE.BoxGeometry(0.054, 0.008, 0.076), polymerMat, 0, 0.114, -0.05);
      addPart(g, new THREE.PlaneGeometry(0.042, 0.034), lensMat, 0, 0.094, -0.05);
      addPart(g, new THREE.RingGeometry(0.0075, 0.0095, 18), reticleGold, 0, 0.094, -0.051);
      addPart(g, new THREE.CircleGeometry(0.0022, 8), reticleRed, 0, 0.094, -0.0515);
      // Flip-up front & rear iron sights
      addPart(g, new THREE.BoxGeometry(0.026, 0.022, 0.018), steelMat, 0, 0.074, -0.495);
      addPart(g, new THREE.BoxGeometry(0.026, 0.014, 0.022), steelMat, 0, 0.07, 0.04);
      // SOPMOD crane stock + castle nut + buffer tube + rubber buttpad
      addPart(g, cylZ(0.022, 0.022, 0.022, 12), steelMat, 0, 0.022, 0.078);
      addPart(g, cylZ(0.017, 0.017, 0.22, 12), steelMat, 0, 0.022, 0.18);
      addPart(g, new THREE.BoxGeometry(0.048, 0.046, 0.16), polymerMat, 0, 0.022, 0.24);
      addPart(g, new THREE.BoxGeometry(0.044, 0.088, 0.095), fdeMat, 0, -0.01, 0.285);
      addPart(g, new THREE.BoxGeometry(0.048, 0.104, 0.022), rubberMat, 0, -0.014, 0.34);

      // Hands positioned realistically for M4 C-clamp grip
      const rHand = buildGlovedHand(false, gloveMat, knuckleMat, null, sleeveMat, cuffMat, null);
      rHand.position.set(0.012, -0.068, 0.048);
      rHand.rotation.set(-0.22, 0.08, -0.1);
      g.add(rHand);
      const lHand = buildGlovedHand(true, gloveMat, knuckleMat, null, sleeveMat, cuffMat, watchFaceMat);
      lHand.position.set(-0.022, -0.014, -0.32);
      lHand.rotation.set(0.08, -0.15, 0.3);
      leftHandPivot.add(lHand);

    } else if (def.id === 'mp7') {
      // Compact sleek polymer SMG body
      addPart(g, new THREE.BoxGeometry(0.052, 0.084, 0.31), polymerMat, 0, 0.008, -0.06);
      addPart(g, new THREE.BoxGeometry(0.054, 0.028, 0.24), receiverMat, 0, 0.036, -0.05);
      addPart(g, new THREE.BoxGeometry(0.046, 0.012, 0.29), steelMat, 0, 0.055, -0.06);
      for (let rz = -0.19; rz <= 0.07; rz += 0.026) {
        addPart(g, new THREE.BoxGeometry(0.048, 0.006, 0.011), receiverMat, 0, 0.062, rz);
      }
      // Side ventilation slots & charging handle
      for (let vz = -0.18; vz <= -0.08; vz += 0.034) {
        addPart(g, new THREE.BoxGeometry(0.056, 0.012, 0.018), boreMat, 0, 0.016, vz);
      }
      boltMesh = addPart(g, new THREE.BoxGeometry(0.018, 0.016, 0.064), chromeMat, 0.031, 0.028, -0.02);
      // Integrated folding vertical foregrip
      addPart(g, cylZ(0.014, 0.015, 0.095, 10), rubberMat, 0, -0.062, -0.175, Math.PI / 2, 0, 0);
      addPart(g, new THREE.BoxGeometry(0.028, 0.024, 0.034), steelMat, 0, -0.032, -0.175);
      // Grip & extended curved magazine
      addPart(g, makePistolGripGeo(), polymerMat, 0, -0.022, 0.004);
      magMesh = new THREE.Group();
      magMesh.position.set(0, -0.042, 0.002);
      addPart(magMesh, makeCurvedMagGeo(0.028, 0.168, 0.044, 0.014), receiverMat, 0, 0, 0);
      addPart(magMesh, new THREE.BoxGeometry(0.034, 0.016, 0.05), goldMat, 0, -0.168, 0.012);
      g.add(magMesh);
      // Barrel & compact suppressor
      addPart(g, cylZ(0.011, 0.011, 0.14, 12), steelMat, 0, 0.02, -0.27);
      addPart(g, cylZ(0.021, 0.021, 0.21, 16), polymerMat, 0, 0.02, -0.45);
      addPart(g, cylZ(0.0225, 0.0225, 0.022, 16), goldMat, 0, 0.02, -0.525);
      addPart(g, new THREE.CircleGeometry(0.01, 12), boreMat, 0, 0.02, -0.556, Math.PI, 0, 0);
      // Side micro laser module
      addPart(g, new THREE.BoxGeometry(0.022, 0.02, 0.062), steelMat, 0.038, 0.022, -0.15);
      addPart(g, new THREE.CircleGeometry(0.005, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), 0.038, 0.022, -0.182, 0, Math.PI, 0);
      // Aimpoint Micro T-2 raised tube red dot optic
      addPart(g, new THREE.BoxGeometry(0.026, 0.024, 0.038), steelMat, 0, 0.072, -0.04);
      addPart(g, cylZ(0.019, 0.019, 0.062, 14), polymerMat, 0, 0.092, -0.04);
      addPart(g, cylZ(0.021, 0.021, 0.008, 14), receiverMat, 0, 0.092, -0.008);
      addPart(g, cylZ(0.021, 0.021, 0.008, 14), receiverMat, 0, 0.092, -0.072);
      addPart(g, new THREE.CircleGeometry(0.015, 14), lensMat, 0, 0.092, -0.012);
      addPart(g, new THREE.CircleGeometry(0.0024, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), 0, 0.092, -0.013);
      // Collapsible twin-bar wire stock
      [-0.028, 0.028].forEach((sx) => {
        addPart(g, cylZ(0.0055, 0.0055, 0.22, 8), steelMat, sx, 0.018, 0.19);
      });
      addPart(g, new THREE.BoxGeometry(0.056, 0.095, 0.024), rubberMat, 0, -0.008, 0.30);

      const rHand = buildGlovedHand(false, gloveMat, knuckleMat, null, sleeveMat, cuffMat, null);
      rHand.position.set(0.012, -0.064, 0.022);
      rHand.rotation.set(-0.2, 0.08, -0.1);
      g.add(rHand);
      const lHand = buildGlovedHand(true, gloveMat, knuckleMat, null, sleeveMat, cuffMat, watchFaceMat);
      lHand.position.set(-0.022, -0.045, -0.165);
      lHand.rotation.set(0.16, -0.18, 0.42);
      leftHandPivot.add(lHand);

    } else {
      // MK-14 EBR Precision Marksman Rifle
      addPart(g, new THREE.BoxGeometry(0.056, 0.062, 0.44), fdeMat, 0, 0.002, -0.08);
      addPart(g, new THREE.BoxGeometry(0.048, 0.036, 0.34), receiverMat, 0, 0.036, -0.06);
      // Full-length quad picatinny rail shroud
      addPart(g, new THREE.BoxGeometry(0.05, 0.046, 0.34), steelMat, 0, 0.016, -0.44);
      addPart(g, new THREE.BoxGeometry(0.038, 0.012, 0.62), steelMat, 0, 0.056, -0.25);
      for (let rz = -0.54; rz <= 0.04; rz += 0.03) {
        addPart(g, new THREE.BoxGeometry(0.04, 0.006, 0.012), receiverMat, 0, 0.063, rz);
      }
      // Reciprocating heavy stainless bolt handle
      boltMesh = addPart(g, new THREE.BoxGeometry(0.022, 0.022, 0.11), chromeMat, 0.036, 0.03, -0.05);
      addPart(g, new THREE.BoxGeometry(0.058, 0.006, 0.22), goldMat, 0, 0.02, -0.18);
      // Gas cylinder underneath + heavy fluted barrel + tactical slotted muzzle brake
      addPart(g, cylZ(0.009, 0.009, 0.38, 10), receiverMat, 0, 0.0, -0.60);
      addPart(g, cylZ(0.0125, 0.0145, 0.36, 14), chromeMat, 0, 0.026, -0.68);
      addPart(g, cylZ(0.021, 0.017, 0.1, 10), polymerMat, 0, 0.026, -0.895);
      addPart(g, new THREE.BoxGeometry(0.046, 0.02, 0.024), boreMat, 0, 0.026, -0.90);
      addPart(g, new THREE.CircleGeometry(0.01, 12), boreMat, 0, 0.026, -0.946, Math.PI, 0, 0);
      // Folded tactical bipod legs under front rail
      [-0.024, 0.024].forEach((bx) => {
        addPart(g, cylZ(0.007, 0.006, 0.18, 8), polymerMat, bx, -0.026, -0.49);
        addPart(g, new THREE.BoxGeometry(0.018, 0.018, 0.022), rubberMat, bx, -0.026, -0.40);
      });
      // Pistol grip & heavy 7.62mm steel box magazine
      addPart(g, makePistolGripGeo(), rubberMat, 0, -0.026, 0.04);
      magMesh = new THREE.Group();
      magMesh.position.set(0, -0.042, -0.13);
      addPart(magMesh, new THREE.BoxGeometry(0.038, 0.135, 0.068), steelMat, 0, -0.062, 0, 0.08, 0, 0);
      addPart(magMesh, new THREE.BoxGeometry(0.042, 0.016, 0.072), rubberMat, 0, -0.13, 0.006, 0.08, 0, 0);
      g.add(magMesh);
      // Precision magnified scope w/ rings, elevation/windage turrets & sunshade
      addPart(g, new THREE.BoxGeometry(0.04, 0.034, 0.024), steelMat, 0, 0.072, -0.16);
      addPart(g, new THREE.BoxGeometry(0.04, 0.034, 0.024), steelMat, 0, 0.072, -0.02);
      addPart(g, cylZ(0.019, 0.019, 0.24, 16), polymerMat, 0, 0.096, -0.09);
      addPart(g, cylZ(0.025, 0.02, 0.085, 16), receiverMat, 0, 0.096, -0.23); // Objective bell
      addPart(g, cylZ(0.024, 0.02, 0.065, 16), receiverMat, 0, 0.096, 0.045); // Eyepiece
      // Turret dials
      addPart(g, new THREE.CylinderGeometry(0.012, 0.012, 0.022, 12), steelMat, 0, 0.122, -0.09);
      addPart(g, cylX(0.011, 0.011, 0.022, 12), steelMat, 0.026, 0.096, -0.09);
      // Glowing amber illuminated scope reticle
      addPart(g, new THREE.CircleGeometry(0.02, 16), lensMat, 0, 0.096, 0.076);
      addPart(g, new THREE.RingGeometry(0.006, 0.0075, 18), reticleGold, 0, 0.096, 0.077);
      addPart(g, new THREE.BoxGeometry(0.028, 0.0014, 0.001), reticleGold, 0, 0.096, 0.077);
      addPart(g, new THREE.BoxGeometry(0.0014, 0.028, 0.001), reticleGold, 0, 0.096, 0.077);
      // Adjustable EBR twin-rail stock + cheek riser + buttpad
      [-0.026, 0.026].forEach((sx) => {
        addPart(g, cylZ(0.0065, 0.0065, 0.24, 8), steelMat, sx, 0.01, 0.22);
      });
      addPart(g, new THREE.BoxGeometry(0.046, 0.036, 0.12), fdeMat, 0, 0.038, 0.24);
      addPart(g, new THREE.BoxGeometry(0.052, 0.105, 0.026), rubberMat, 0, -0.008, 0.34);

      const rHand = buildGlovedHand(false, gloveMat, knuckleMat, null, sleeveMat, cuffMat, null);
      rHand.position.set(0.012, -0.068, 0.052);
      rHand.rotation.set(-0.22, 0.08, -0.1);
      g.add(rHand);
      const lHand = buildGlovedHand(true, gloveMat, knuckleMat, null, sleeveMat, cuffMat, watchFaceMat);
      lHand.position.set(-0.02, -0.018, -0.34);
      lHand.rotation.set(0.08, -0.12, 0.28);
      leftHandPivot.add(lHand);
    }

    g.add(leftHandPivot);
    g.visible = false;
    return {
      group: g,
      magMesh,
      magBasePos: magMesh ? magMesh.position.clone() : null,
      boltMesh,
      boltBaseZ: boltMesh ? boltMesh.position.z : 0,
      leftHand: leftHandPivot
    };
  }

  function init(threeScene, threeCamera) {
    scene = threeScene;
    camera = threeCamera;
    vmRoot = new THREE.Group();
    vmRoot.position.set(0.24, -0.23, -0.44);
    camera.add(vmRoot);

    weaponObjs = DEFS.map((d) => {
      const obj = buildWeaponModel(d);
      vmRoot.add(obj.group);
      return obj;
    });

    // Multi-plane star + forward gas jet muzzle flash
    muzzleGroup = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0.98, side: THREE.DoubleSide });
    const outerMat = new THREE.MeshBasicMaterial({ color: 0xffa03b, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.085), outerMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.085), outerMat);
    p2.rotation.z = Math.PI / 2;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.075), outerMat);
    p3.rotation.z = Math.PI / 4;
    const p4 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.075), outerMat);
    p4.rotation.z = -Math.PI / 4;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 1), coreMat);
    muzzleJet = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.28, 10, 1, true), outerMat);
    muzzleJet.rotation.x = -Math.PI / 2;
    muzzleJet.position.z = -0.14;
    muzzleGroup.add(p1, p2, p3, p4, core, muzzleJet);
    muzzleGroup.visible = false;
    vmRoot.add(muzzleGroup);

    muzzleLight = new THREE.PointLight(0xffbe5c, 0, 18);
    muzzleLight.position.set(0, 0.06, -1.05);
    vmRoot.add(muzzleLight);

    // Tactical weapon-mounted flashlight (illuminates corridors & operators)
    tacLight = new THREE.SpotLight(0xfff1d6, 0, 28, Math.PI / 5.4, 0.58, 1.4);
    tacLight.position.set(0.18, -0.12, -0.2);
    tacTarget = new THREE.Object3D();
    tacTarget.position.set(0, -0.05, -14);
    camera.add(tacLight);
    camera.add(tacTarget);
    tacLight.target = tacTarget;

    // Subtle green tactical laser target dot on walls/enemies
    laserDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x45ff9a, transparent: true, opacity: 0.9, depthTest: true })
    );
    laserDot.visible = false;
    scene.add(laserDot);

    const lGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    laserLine = new THREE.Line(
      lGeo,
      new THREE.LineBasicMaterial({ color: 0x45ff9a, transparent: true, opacity: 0.14 })
    );
    laserLine.visible = false;
    scene.add(laserLine);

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
    boltKick = 0;
    barrelHeat = 0;
    adsLerp = 0;
    sprintLerp = 0;
    swayLagX = 0; swayLagY = 0;
    grenades = 3;
    smokes = 2;
    grenadeCooldown = 0;
    weaponObjs.forEach((o, i) => (o.group.visible = i === 0));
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
    weaponObjs.forEach((o, i) => (o.group.visible = i === curIndex));
  }

  function switchWeapon(idx) {
    if (idx === curIndex || idx < 0 || idx >= DEFS.length || switchTimer > 0) return;
    pendingSwitch = idx;
    switchTimer = 0.28;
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
    const count = isEnemy ? 8 : 10;
    const col = isEnemy ? 0xc22820 : 0xdcc49c;
    const sparkCol = isEnemy ? 0xff4c3b : 0xffe89e;
    const geo = new THREE.BoxGeometry(0.044, 0.044, 0.044);
    for (let i = 0; i < count; i++) {
      const m = new THREE.MeshBasicMaterial({ color: !isEnemy && i < 4 ? sparkCol : col, transparent: true, opacity: 0.96 });
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.copy(point);
      scene.add(mesh);
      particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 6.0,
        vy: Math.random() * 4.2 + 0.9,
        vz: (Math.random() - 0.5) * 6.0,
        life: 0.24 + Math.random() * 0.26,
        grav: 13.5
      });
    }
    if (!isEnemy) {
      // Concrete dust plume
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 7, 7),
        new THREE.MeshBasicMaterial({ color: 0xb8bec6, transparent: true, opacity: 0.4, depthWrite: false })
      );
      puff.position.copy(point);
      scene.add(puff);
      particles.push({ mesh: puff, vx: 0, vy: 0.42, vz: 0, life: 0.36, grav: 0, scaleRate: 3.6 });

      // Crisp scorched bullet crater + dusty rim
      const d = new THREE.Group();
      d.add(new THREE.Mesh(decalGeo, decalMat));
      d.add(new THREE.Mesh(decalRingGeo, decalRingMat));
      d.position.copy(point);
      d.lookAt(camera.position);
      d.position.addScaledVector(new THREE.Vector3().subVectors(camera.position, point).normalize(), 0.022);
      scene.add(d);
      decals.push(d);
      if (decals.length > MAX_DECALS) {
        const old = decals.shift();
        scene.remove(old);
      }
    }
  }

  function spawnMuzzleSmoke(intense = false) {
    const def = DEFS[curIndex];
    const wp = new THREE.Vector3(0, 0.025, def.muzzleZ - 0.02);
    vmRoot.localToWorld(wp);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(intense ? 0.08 : 0.055, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xd0d8e0, transparent: true, opacity: intense ? 0.38 : 0.26, depthWrite: false })
    );
    m.position.copy(wp);
    scene.add(m);
    particles.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 0.3,
      vy: 0.65 + Math.random() * 0.35,
      vz: (Math.random() - 0.5) * 0.3,
      life: intense ? 0.48 : 0.32,
      grav: 0,
      scaleRate: intense ? 5.2 : 4.2
    });
  }

  // Real 3D glowing volumetric tracer bolt aligned between muzzle & impact
  function spawnTracer(from, to, color = 0xffe49e) {
    const diff = new THREE.Vector3().subVectors(to, from);
    const totalLen = diff.length();
    if (totalLen < 0.8) return;
    const dir = diff.clone().normalize();
    const segLen = Math.min(4.8, totalLen * 0.45);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, depthWrite: false });
    const mesh = new THREE.Mesh(tracerGeo, m);
    mesh.scale.set(1, 1, segLen);
    mesh.position.copy(from).addScaledVector(dir, Math.min(totalLen * 0.35, segLen * 0.5 + 0.6));
    mesh.lookAt(to);
    scene.add(mesh);
    tracers.push({
      mesh, dir, speed: Math.max(95, totalLen * 12),
      life: 0.085, maxLife: 0.085, mat: m
    });
  }

  function ejectShell() {
    const shell = new THREE.Group();
    shell.add(new THREE.Mesh(shellGeo, shellMat));
    shell.add(new THREE.Mesh(shellNeckGeo, shellMat));
    const worldPos = new THREE.Vector3(0.068, 0.032, -0.055);
    vmRoot.localToWorld(worldPos);
    shell.position.copy(worldPos);
    const right = new THREE.Vector3(1, 0.7, 0.15).applyQuaternion(camera.quaternion).normalize();
    scene.add(shell);
    casings.push({
      mesh: shell,
      vx: right.x * (2.3 + Math.random() * 0.9),
      vy: 1.7 + Math.random() * 0.9,
      vz: right.z * (2.3 + Math.random() * 0.9),
      life: 1.35,
      bounced: false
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
    recoilKick = Math.min(1, recoilKick + (playerState.ads ? 0.36 : 0.62));
    boltKick = 1.0;
    barrelHeat = Math.min(1.0, barrelHeat + 0.22);

    // Distinct weapon flash signature (suppressed tight burst vs roaring DMR brake)
    muzzleGroup.position.set(0, 0.022, def.muzzleZ);
    muzzleGroup.visible = true;
    muzzleGroup.rotation.z = Math.random() * Math.PI * 2;
    const flashScale = def.id === 'mk14' ? 1.55 : (def.id === 'mp7' ? 0.58 : 0.74);
    muzzleGroup.scale.setScalar(flashScale * (0.85 + Math.random() * 0.42));
    muzzleJet.visible = def.id === 'mk14';
    muzzleLight.intensity = def.id === 'mk14' ? 7.2 : 4.2;
    muzzleTimer = def.id === 'mk14' ? 0.056 : 0.04;

    window.BreachAudio.playShot(def.id, 1.0, false);
    ejectShell();
    spawnMuzzleSmoke(def.id === 'mk14' || barrelHeat > 0.65);

    let spread = def.spread;
    if (playerState.ads) spread *= 0.30;
    if (playerState.crouching) spread *= 0.56;
    if (playerState.speed > 3.2) spread *= 1.85;
    else if (playerState.speed > 0.6 && !playerState.ads) spread *= 1.25;

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const origin = camera.position.clone();
    const worldHit = window.BreachWorld.raycastWalls(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, def.range, false);
    const enemyHit = window.BreachAI.raycastEnemies(origin, dir, worldHit.dist, playerState.floor);

    const muzzleWorld = new THREE.Vector3(0, 0.022, def.muzzleZ);
    vmRoot.localToWorld(muzzleWorld);

    if (enemyHit) {
      const dmg = enemyHit.headshot ? Math.round(def.dmg * 1.85) : def.dmg;
      const killed = window.BreachAI.damageEnemy(enemyHit.enemy, dmg, origin);
      spawnImpact(enemyHit.point, true);
      spawnTracer(muzzleWorld, enemyHit.point, def.id === 'mk14' ? 0xffd268 : 0xffe49e);
      if (onShotHit) onShotHit(true, killed, enemyHit.headshot);
    } else if (worldHit.hit) {
      const pt = origin.clone().addScaledVector(dir, worldHit.dist);
      spawnImpact(pt, false);
      spawnTracer(muzzleWorld, pt, def.id === 'mk14' ? 0xffd268 : 0xffe49e);
      if (onShotHit) onShotHit(false, false, false);
    } else {
      spawnTracer(muzzleWorld, origin.clone().addScaledVector(dir, 55), 0xffe49e);
    }

    window.BreachAI.alertSound(origin.x, origin.z, playerState.floor, def.suppressed ? 18 : 30);

    if (st.mag === 0 && st.res > 0) startReload();
    const recScale = playerState.ads ? 0.5 : 1.0;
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
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.21, 12), mat(col, 0.48, 0.42));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.083, 0.036, 12), mat(type === 'frag' ? 0xd9a72e : 0x4ea8de, 0.4, 0.3));
    band.position.y = 0.02;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.05, 10), mat(0x2a2f36, 0.4, 0.72));
    cap.position.y = 0.12;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), new THREE.MeshBasicMaterial({ color: type === 'frag' ? 0xff3b30 : 0x4ea8de }));
    led.position.y = 0.15;
    g.add(body, band, cap, led);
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
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffaa44, transparent: true, opacity: 0.96 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 12), fireMat);
    core.position.copy(pos);
    scene.add(core);
    particles.push({ mesh: core, vx: 0, vy: 0.5, vz: 0, life: 0.48, grav: 0, scaleRate: 6.8 });

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe49e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.85, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.12, pos.z);
    scene.add(ring);
    particles.push({ mesh: ring, vx: 0, vy: 0, vz: 0, life: 0.42, grav: 0, scaleRate: 14.0 });

    for (let i = 0; i < 26; i++) {
      const sp = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.13, 0.13),
        new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffe082 : (i % 3 === 1 ? 0xff7b29 : 0x3b3f44) })
      );
      sp.position.copy(pos);
      scene.add(sp);
      particles.push({
        mesh: sp,
        vx: (Math.random() - 0.5) * 16,
        vy: Math.random() * 11 + 2.5,
        vz: (Math.random() - 0.5) * 16,
        life: 0.55 + Math.random() * 0.48,
        grav: 17
      });
    }

    const fl = window.BreachWorld.detectFloor(pos.y, pos.z);
    window.BreachAI.alertSound(pos.x, pos.z, fl, 34);
    if (onExplosion) onExplosion(pos, 7.5, 140);
  }

  function update(dt, playerState, onExplosion, lookDeltaX = 0, lookDeltaY = 0) {
    if (fireCooldown > 0) fireCooldown -= dt;
    if (grenadeCooldown > 0) grenadeCooldown -= dt;
    recoilKick = Math.max(0, recoilKick - dt * 5.8);
    boltKick = Math.max(0, boltKick - dt * 15);
    barrelHeat = Math.max(0, barrelHeat - dt * 0.35);
    breathPhase += dt * 1.85;

    const def = DEFS[curIndex];
    const obj = weaponObjs[curIndex];
    const targetAds = playerState.ads && !reloading && switchTimer <= 0 ? 1 : 0;
    adsLerp += (targetAds - adsLerp) * Math.min(1, dt * 13);

    const targetSprint = playerState.sprinting && !playerState.ads && !reloading && playerState.speed > 2.2 ? 1 : 0;
    sprintLerp += (targetSprint - sprintLerp) * Math.min(1, dt * 9.5);

    const baseFov = baseFovPref + sprintLerp * 5.8;
    const desiredFov = baseFov + (def.adsFov - baseFov) * adsLerp;
    if (Math.abs(camera.fov - desiredFov) > 0.05) {
      camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * 14);
      camera.updateProjectionMatrix();
    }

    if (muzzleTimer > 0) {
      muzzleTimer -= dt;
      if (muzzleTimer <= 0) {
        muzzleGroup.visible = false;
        muzzleLight.intensity = 0;
      }
    }

    // Dynamic tactical flashlight shines stronger indoors
    if (tacLight) {
      const wantFlash = dynLightsAllowed && !reloading && playerState.inBuilding && playerState.floor < window.BreachWorld.MAX_FLOOR;
      const targetInt = wantFlash ? 1.55 : 0.25 * (dynLightsAllowed ? 1 : 0);
      tacLight.intensity += (targetInt - tacLight.intensity) * Math.min(1, dt * 8);
    }

    // Subtle green laser dot projected onto walls/cover for M4/MP7
    if (laserDot && laserLine) {
      const showLaser = !reloading && switchTimer <= 0 && !playerState.sprinting && def.id !== 'mk14';
      if (showLaser) {
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const org = camera.position;
        const wHit = window.BreachWorld.raycastWalls(org.x, org.y, org.z, dir.x, dir.y, dir.z, 38, false);
        const eHit = window.BreachAI.raycastEnemies(org, dir, wHit.dist, playerState.floor);
        const hitDist = eHit ? Math.max(0.5, org.distanceTo(eHit.point)) : wHit.dist;
        if (hitDist < 37) {
          const hitPt = eHit ? eHit.point.clone() : org.clone().addScaledVector(dir, hitDist - 0.04);
          laserDot.position.copy(hitPt);
          laserDot.visible = true;
          const emit = new THREE.Vector3(0.042, 0.032, def.id === 'm4' ? -0.44 : -0.185);
          vmRoot.localToWorld(emit);
          const posAttr = laserLine.geometry.attributes.position;
          posAttr.setXYZ(0, emit.x, emit.y, emit.z);
          posAttr.setXYZ(1, hitPt.x, hitPt.y, hitPt.z);
          posAttr.needsUpdate = true;
          laserLine.visible = true;
        } else {
          laserDot.visible = false;
          laserLine.visible = false;
        }
      } else {
        laserDot.visible = false;
        laserLine.visible = false;
      }
    }

    if (obj && obj.boltMesh) {
      obj.boltMesh.position.z = obj.boltBaseZ + boltKick * 0.068;
    }

    let switchDrop = 0;
    if (switchTimer > 0) {
      switchTimer -= dt;
      if (pendingSwitch >= 0 && switchTimer <= 0.14) {
        weaponObjs[curIndex].group.visible = false;
        curIndex = pendingSwitch;
        weaponObjs[curIndex].group.visible = true;
        pendingSwitch = -1;
      }
      switchDrop = Math.sin((switchTimer / 0.28) * Math.PI) * 0.28;
    }

    let reloadDrop = 0, reloadTilt = 0;
    if (reloading) {
      reloadTimer -= dt;
      const pct = 1 - Math.max(0, reloadTimer / def.reloadTime);
      if (reloadStage === 0 && pct > 0.44) {
        reloadStage = 1;
        window.BreachAudio.playReload('in');
      } else if (reloadStage === 1 && pct > 0.80) {
        reloadStage = 2;
        window.BreachAudio.playReload('bolt');
      }
      reloadDrop = Math.sin(pct * Math.PI) * 0.15;
      reloadTilt = Math.sin(pct * Math.PI) * 0.62;

      if (obj && obj.magMesh && obj.magBasePos) {
        const magOut = pct < 0.34 ? pct / 0.34 : (pct < 0.56 ? 1 : (pct < 0.82 ? 1 - (pct - 0.56) / 0.26 : 0));
        obj.magMesh.position.y = obj.magBasePos.y - magOut * 0.22;
        obj.magMesh.rotation.z = magOut * 0.22;
        obj.leftHand.position.set(magOut * 0.04, -magOut * 0.18, magOut * 0.14);
      }

      if (reloadTimer <= 0) {
        const need = def.magSize - ammo[curIndex].mag;
        const take = Math.min(need, ammo[curIndex].res);
        ammo[curIndex].mag += take;
        ammo[curIndex].res -= take;
        reloading = false;
        if (obj && obj.magMesh && obj.magBasePos) {
          obj.magMesh.position.copy(obj.magBasePos);
          obj.magMesh.rotation.z = 0;
          obj.leftHand.position.set(0, 0, 0);
        }
      }
    } else if (obj && obj.magMesh && obj.magBasePos) {
      obj.magMesh.position.copy(obj.magBasePos);
      obj.magMesh.rotation.z = 0;
      obj.leftHand.position.set(0, 0, 0);
    }

    const targetLagX = Math.max(-0.045, Math.min(0.045, -lookDeltaX * 0.9));
    const targetLagY = Math.max(-0.038, Math.min(0.038, lookDeltaY * 0.75));
    swayLagX += (targetLagX - swayLagX) * Math.min(1, dt * 11);
    swayLagY += (targetLagY - swayLagY) * Math.min(1, dt * 11);

    const moveFactor = Math.min(1, playerState.speed / 4.5) * (1 - adsLerp * 0.78) * swayScalePref;
    bobPhase += dt * (2.6 + moveFactor * 8.4 + sprintLerp * 2.2);
    const swayX = Math.sin(bobPhase) * 0.012 * moveFactor + Math.sin(breathPhase * 0.65) * 0.002 * (1 - adsLerp) * swayScalePref;
    const swayY = Math.abs(Math.cos(bobPhase)) * 0.01 * moveFactor + Math.sin(breathPhase) * 0.0026 * (1 - adsLerp * 0.6) * swayScalePref;

    const basePosX = 0.24 + (def.adsOffset.x - 0.24) * adsLerp - sprintLerp * 0.08;
    const basePosY = -0.23 + (def.adsOffset.y - (-0.23)) * adsLerp - sprintLerp * 0.05;
    const basePosZ = -0.44 + (def.adsOffset.z - (-0.44)) * adsLerp + sprintLerp * 0.04;
    vmRoot.position.set(
      basePosX + swayX + swayLagX * (1 - adsLerp * 0.7),
      basePosY - swayY - switchDrop - reloadDrop + swayLagY * (1 - adsLerp * 0.7),
      basePosZ + recoilKick * 0.082
    );
    vmRoot.rotation.set(
      recoilKick * 0.12 - reloadTilt * 0.48 - sprintLerp * 0.16,
      sprintLerp * 0.42 + swayLagX * 1.4,
      reloadTilt * 0.36 + sprintLerp * 0.2
    );

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); continue; }
      p.vy -= (p.grav || 0) * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.scaleRate) {
        p.mesh.scale.setScalar(1 + Math.max(0, 0.5 - p.life) * p.scaleRate);
        p.mesh.material.opacity = Math.max(0, p.life * 2);
      }
    }

    const W = window.BreachWorld;
    for (let i = casings.length - 1; i >= 0; i--) {
      const c = casings[i];
      c.life -= dt;
      if (c.life <= 0) { scene.remove(c.mesh); casings.splice(i, 1); continue; }
      c.vy -= 14.5 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      const floorY = W.sampleFloorY(c.mesh.position.x, c.mesh.position.z, c.mesh.position.y).y;
      if (c.mesh.position.y <= floorY + 0.02) {
        c.mesh.position.y = floorY + 0.02;
        if (!c.bounced && window.BreachAudio.playCasingClink) {
          c.bounced = true;
          window.BreachAudio.playCasingClink(playerState.surface);
        }
        c.vy = -c.vy * 0.4;
        c.vx *= 0.62;
        c.vz *= 0.62;
      }
      c.mesh.rotation.x += dt * 16;
      c.mesh.rotation.z += dt * 11;
    }

    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        scene.remove(t.mesh);
        t.mat.dispose();
        tracers.splice(i, 1);
      } else {
        t.mesh.position.addScaledVector(t.dir, t.speed * dt);
        t.mat.opacity = 0.9 * (t.life / t.maxLife);
      }
    }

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

  function setCameraPrefs(fov, swayEnabled, dynLightsOn) {
    if (typeof fov === 'number' && fov >= 55 && fov <= 105) baseFovPref = fov;
    swayScalePref = swayEnabled === false ? 0.15 : 1.0;
    if (typeof dynLightsOn === 'boolean') dynLightsAllowed = dynLightsOn;
  }

  return {
    DEFS, init, reset, getState, serializeState, restoreState,
    switchWeapon, cycleWeapon, startReload, resupply,
    tryFire, throwGrenade, spawnImpact, spawnTracer, update, clearEffects, setCameraPrefs
  };
})();
