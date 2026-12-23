/* 50-Story Skyscraper Architecture, Metropolis Skyline, Helicopter, Rain, Traffic & Solid Physics */
window.BreachWorld = (function () {
  const FLOOR_H = 3.5;
  const MAX_FLOOR = 50;
  const HALF_W = 16.0;
  const HALF_D = 14.0;
  const ROOF_Y = (MAX_FLOOR - 1) * FLOOR_H; // 171.5m
  const STREET_Y = -0.6;
  const STAIR_Z_ENTRY = -6.2;
  const STAIR_Z_MID = -10.8;
  const STAIR_Z_BACK = -13.4;
  const STAIR_HALF_W = 4.6;
  const FLIGHT_LEN = STAIR_Z_ENTRY - STAIR_Z_MID;

  let scene = null;
  let tex = null;
  let loadedFloors = new Map();
  let staticColliders = [];
  let mainDoors = { left: null, right: null, collider: null, open: false, progress: 0 };
  let rooftopBeacons = [];
  let cityBeacons = [];
  let extractionRing = null;
  let extractionLight = null;
  let suvStrobes = [];
  let trafficCars = [];
  let rainPoints = null;
  let heliGroup = null;
  let heliMainRotor = null;
  let heliTailRotor = null;
  let heliBeam = null;
  let skyDome = null;
  let dustPoints = null;
  let cityGroup = null;
  let towerShellGroup = null;
  let roofSpinners = [];
  let mats = {};
  let smokeClouds = [];
  let heliSpotPool = null;
  let lobbyGlowLight = null;
  let streetLights = [];
  let neonSigns = [];
  let floorRigLights = [];
  let allowRain = true;
  let allowDynLights = true;

  const ARCHETYPES = [
    'LOBBY SECURITY',
    'CORPORATE OFFICES',
    'OPEN BULLPEN',
    'DATA VAULT',
    'EXECUTIVE OPS',
    'PENTHOUSE COMMAND'
  ];

  function floorBaseY(f) { return (f - 1) * FLOOR_H; }

  function getFloorName(f) {
    if (f <= 0) return 'PLAZA EXTERIOR';
    if (f === 1) return 'LOBBY SECURITY';
    if (f === 49) return 'PENTHOUSE COMMAND';
    if (f === 50) return 'ROOF';
    return ARCHETYPES[((f - 2) % 4) + 1];
  }

  function getFloorTheme(f) {
    if (f <= 0 || f === MAX_FLOOR) return { hemiSky: 0x90b4e0, hemiGnd: 0x262933, innerCol: 0xfff0d6, innerInt: 0.35 };
    const name = getFloorName(f);
    if (name === 'DATA VAULT') return { hemiSky: 0x6ba6cc, hemiGnd: 0x16222c, innerCol: 0x8fd3ff, innerInt: 1.05 };
    if (name === 'LOBBY SECURITY' || name === 'EXECUTIVE OPS' || name === 'PENTHOUSE COMMAND') {
      return { hemiSky: 0x9fb2cb, hemiGnd: 0x332a22, innerCol: 0xffe4b5, innerInt: 0.96 };
    }
    return { hemiSky: 0x8faed4, hemiGnd: 0x242a32, innerCol: 0xf4f0e4, innerInt: 0.88 };
  }

  function makeBox(w, h, d, mat, x, y, z, castShadow = false, receiveShadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    return m;
  }

  function init(threeScene, quality) {
    scene = threeScene;
    tex = window.BreachTextures;

    mats = {
      facade: new THREE.MeshStandardMaterial({
        map: tex.get('facade'),
        bumpMap: tex.get('facadeBump'),
        bumpScale: 0.08,
        roughness: 0.28,
        metalness: 0.56,
        emissive: new THREE.Color('#282014'),
        emissiveMap: tex.get('facade'),
        emissiveIntensity: 0.82
      }),
      slate: new THREE.MeshStandardMaterial({
        map: tex.get('slate'),
        bumpMap: tex.get('concreteBump'),
        bumpScale: 0.025,
        roughness: 0.48,
        metalness: 0.36
      }),
      concrete: new THREE.MeshStandardMaterial({
        map: tex.get('concrete'),
        bumpMap: tex.get('concreteBump'),
        bumpScale: 0.05,
        roughness: 0.82,
        metalness: 0.08
      }),
      lobbyFloor: new THREE.MeshStandardMaterial({ map: tex.get('lobbyFloor'), roughness: 0.18, metalness: 0.36 }),
      officeFloor: new THREE.MeshStandardMaterial({ map: tex.get('officeFloor'), roughness: 0.74, metalness: 0.06 }),
      ceiling: new THREE.MeshStandardMaterial({ map: tex.get('ceiling'), roughness: 0.88, metalness: 0.04 }),
      stair: new THREE.MeshStandardMaterial({ map: tex.get('stair'), roughness: 0.46, metalness: 0.44 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.9, emissive: 0x4f3c08, emissiveIntensity: 0.45 }),
      goldGlow: new THREE.MeshBasicMaterial({ color: 0xf5d466 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x48789c, transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.82, side: THREE.DoubleSide }),
      glassDoor: new THREE.MeshStandardMaterial({ color: 0x76b4d6, transparent: true, opacity: 0.40, roughness: 0.08, metalness: 0.72 }),
      railGlass: new THREE.MeshStandardMaterial({ color: 0x82b8d8, transparent: true, opacity: 0.28, roughness: 0.12, metalness: 0.56, side: THREE.DoubleSide }),
      wall: new THREE.MeshStandardMaterial({ map: tex.get('concrete'), bumpMap: tex.get('concreteBump'), bumpScale: 0.03, color: 0x9aa6b4, roughness: 0.76, metalness: 0.08 }),
      wallDark: new THREE.MeshStandardMaterial({ map: tex.get('slate'), color: 0x768292, roughness: 0.58, metalness: 0.24 }),
      wood: new THREE.MeshStandardMaterial({ map: tex.get('wood'), roughness: 0.48, metalness: 0.1 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x36404d, roughness: 0.34, metalness: 0.84 }),
      doorLeaf: new THREE.MeshStandardMaterial({ color: 0x2c3644, roughness: 0.42, metalness: 0.48 }),
      server: new THREE.MeshStandardMaterial({ map: tex.get('server'), emissive: 0x0b2a40, emissiveMap: tex.get('server'), emissiveIntensity: 0.9, roughness: 0.34, metalness: 0.65 }),
      asphalt: new THREE.MeshStandardMaterial({
        map: tex.get('asphalt'),
        roughnessMap: tex.get('asphaltRough'),
        roughness: 0.78,
        metalness: 0.18
      }),
      sidewalk: new THREE.MeshStandardMaterial({ map: tex.get('sidewalk'), bumpMap: tex.get('concreteBump'), bumpScale: 0.03, roughness: 0.72, metalness: 0.12 }),
      helipad: new THREE.MeshStandardMaterial({ map: tex.get('helipad'), roughness: 0.66, metalness: 0.14 }),
      ledLight: new THREE.MeshBasicMaterial({ color: 0xfff3d8 }),
      redBeacon: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
      blueBeacon: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      crateMat: new THREE.MeshStandardMaterial({ color: 0x2c4736, roughness: 0.54, metalness: 0.42 }),
      cityWins: [
        new THREE.MeshStandardMaterial({ map: tex.get('cityWindow'), emissive: 0x302618, emissiveMap: tex.get('cityWindow'), emissiveIntensity: 0.72, roughness: 0.52, metalness: 0.28 }),
        new THREE.MeshStandardMaterial({ map: tex.get('cityWindowB'), emissive: 0x3a2a16, emissiveMap: tex.get('cityWindowB'), emissiveIntensity: 0.68, roughness: 0.65, metalness: 0.18 }),
        new THREE.MeshStandardMaterial({ map: tex.get('cityWindowC'), emissive: 0x16283d, emissiveMap: tex.get('cityWindowC'), emissiveIntensity: 0.78, roughness: 0.34, metalness: 0.55 })
      ],
      foliage: new THREE.MeshStandardMaterial({ color: 0x25442e, roughness: 0.88 }),
      sofa: new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.8 }),
      chairMat: new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.7, metalness: 0.2 }),
      monitor: new THREE.MeshBasicMaterial({ color: 0x52b6f0 }),
      stairGlow: new THREE.MeshBasicMaterial({ color: 0xf0c954 }),
      suvBody: new THREE.MeshStandardMaterial({ color: 0x151b22, roughness: 0.26, metalness: 0.78 })
    };

    mats.glass = new THREE.MeshStandardMaterial({ color: 0x5c96bd, transparent: true, opacity: 0.28, roughness: 0.06, metalness: 0.92, side: THREE.DoubleSide });
    mats.exitSign = new THREE.MeshBasicMaterial({ map: tex.makeExitSignTexture(), side: THREE.DoubleSide });
    mats.hazard = new THREE.MeshStandardMaterial({ map: tex.get('hazardStripe'), roughness: 0.58, metalness: 0.24 });
    mats.marble = new THREE.MeshStandardMaterial({ map: tex.get('marbleWall'), roughness: 0.22, metalness: 0.34 });
    mats.fireRed = new THREE.MeshStandardMaterial({ color: 0xb9221d, roughness: 0.36, metalness: 0.42 });
    mats.lampPool = new THREE.MeshBasicMaterial({ color: 0xffe4b2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    mats.mullion = new THREE.MeshStandardMaterial({ map: tex.get('brushedMetal'), color: 0x28323e, roughness: 0.3, metalness: 0.85 });

    buildSkyDome();
    buildDustMotes();
    buildRain(quality);
    buildExteriorAndTower();
    buildExtractionHelicopter();
    buildFloorRigLights();
    streamFloorsAround(1);
  }

  function buildFloorRigLights() {
    floorRigLights = [];
    const specs = [
      { x: -10.0, z: 6.8, color: 0xffd89c, int: 1.05, dist: 22 },
      { x: 10.0, z: 6.8, color: 0x8ccbff, int: 0.92, dist: 22 },
      { x: 0.0, z: -10.2, color: 0xf5d466, int: 1.15, dist: 18 },
      { x: 0.0, z: 10.5, color: 0xfff0d0, int: 0.72, dist: 18 }
    ];
    specs.forEach((s) => {
      const pt = new THREE.PointLight(s.color, s.int, s.dist);
      pt.position.set(s.x, 2.8, s.z);
      scene.add(pt);
      floorRigLights.push({ light: pt, baseX: s.x, baseZ: s.z, baseInt: s.int });
    });
  }

  function buildSkyDome() {
    const geo = new THREE.SphereGeometry(285, 28, 18);
    const mat = new THREE.MeshBasicMaterial({ map: tex.get('sky'), side: THREE.BackSide, fog: false });
    skyDome = new THREE.Mesh(geo, mat);

    // Moon with atmospheric halo
    const moon = new THREE.Mesh(new THREE.CircleGeometry(9.2, 24), new THREE.MeshBasicMaterial({ color: 0xf8f0dd, fog: false }));
    moon.position.set(-105, 128, -205);
    moon.lookAt(0, 0, 0);
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(19, 24),
      new THREE.MeshBasicMaterial({ color: 0xaec8ea, transparent: true, opacity: 0.14, fog: false })
    );
    halo.position.set(-106, 128, -207);
    halo.lookAt(0, 0, 0);
    skyDome.add(halo, moon);
    scene.add(skyDome);
  }

  function buildDustMotes() {
    const count = 110;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 28;
      pos[i * 3 + 1] = 0.4 + Math.random() * 2.8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xf6e6c4, size: 0.085, transparent: true, opacity: 0.36, depthWrite: false });
    dustPoints = new THREE.Points(geo, mat);
    scene.add(dustPoints);
  }

  function buildRain(quality) {
    const count = quality === 'low' ? 140 : (quality === 'high' ? 420 : 260);
    const pos = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 64;
      const ry = Math.random() * 34;
      const rz = 15 + Math.random() * 44;
      const len = 0.55 + Math.random() * 0.4;
      pos[i * 6] = rx; pos[i * 6 + 1] = ry; pos[i * 6 + 2] = rz;
      pos[i * 6 + 3] = rx - 0.05; pos[i * 6 + 4] = ry - len; pos[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xb6cce4, transparent: true, opacity: 0.24, depthWrite: false });
    rainPoints = new THREE.LineSegments(geo, mat);
    scene.add(rainPoints);
  }

  function buildExtractionHelicopter() {
    heliGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1b222a, roughness: 0.38, metalness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x3f6e8e, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.72 });
    // Fuselage & nose cockpit
    heliGroup.add(makeBox(2.4, 1.5, 5.2, hullMat, 0, 0, 0));
    heliGroup.add(makeBox(2.1, 1.05, 1.4, glassMat, 0, -0.05, 3.0));
    heliGroup.add(makeBox(2.46, 0.14, 4.8, mats.gold, 0, -0.1, 0));
    // Tail boom & stabilizer fin
    heliGroup.add(makeBox(0.55, 0.55, 5.6, hullMat, 0, 0.25, -5.2));
    heliGroup.add(makeBox(0.18, 1.5, 0.95, hullMat, 0, 0.85, -7.8));
    heliGroup.add(makeBox(2.6, 0.12, 0.7, hullMat, 0, 0.32, -6.5));
    // Landing skids
    [-1.15, 1.15].forEach((sx) => {
      heliGroup.add(makeBox(0.14, 0.14, 4.6, mats.metal, sx, -1.25, 0.2));
      heliGroup.add(makeBox(0.12, 0.65, 0.12, mats.metal, sx, -0.95, 1.2));
      heliGroup.add(makeBox(0.12, 0.65, 0.12, mats.metal, sx, -0.95, -1.0));
    });
    // Spinning main rotor
    heliMainRotor = new THREE.Group();
    heliMainRotor.position.set(0, 1.05, 0);
    heliMainRotor.add(makeBox(0.32, 0.45, 0.32, mats.metal, 0, -0.15, 0));
    heliMainRotor.add(makeBox(11.5, 0.06, 0.38, mats.metal, 0, 0.08, 0));
    heliMainRotor.add(makeBox(0.38, 0.06, 11.5, mats.metal, 0, 0.08, 0));
    heliGroup.add(heliMainRotor);
    // Spinning tail rotor
    heliTailRotor = new THREE.Group();
    heliTailRotor.position.set(0.28, 0.85, -7.85);
    heliTailRotor.add(makeBox(0.06, 2.1, 0.16, mats.metal, 0, 0, 0));
    heliTailRotor.add(makeBox(0.06, 0.16, 2.1, mats.metal, 0, 0, 0));
    heliGroup.add(heliTailRotor);
    // Nav beacons
    const nRed = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), mats.redBeacon);
    nRed.position.set(-1.3, 0, 0.8);
    const nBlu = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), mats.blueBeacon);
    nBlu.position.set(1.3, 0, 0.8);
    heliGroup.add(nRed, nBlu);
    // Volumetric searchlight cone
    const coneGeo = new THREE.ConeGeometry(4.5, 22, 16, 1, true);
    coneGeo.translate(0, -11, 0);
    heliBeam = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.085, side: THREE.DoubleSide, depthWrite: false })
    );
    heliBeam.position.set(0, -0.8, 2.6);
    heliBeam.rotation.x = 0.24;
    heliGroup.add(heliBeam);

    heliGroup.position.set(22, ROOF_Y + 26, -10);
    scene.add(heliGroup);

    // Glowing searchlight pool projected across the rooftop helipad
    const poolGeo = new THREE.CircleGeometry(4.8, 28);
    poolGeo.rotateX(-Math.PI / 2);
    heliSpotPool = new THREE.Mesh(
      poolGeo,
      new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.2, depthWrite: false })
    );
    heliSpotPool.position.set(0, ROOF_Y + 0.09, 5.2);
    scene.add(heliSpotPool);
  }

  function addStaticCol(minX, maxX, minY, maxY, minZ, maxZ, tag = 'wall') {
    staticColliders.push({ minX, maxX, minY, maxY, minZ, maxZ, tag });
  }

  function buildTacticalSUV(x, y, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    g.add(makeBox(2.25, 0.9, 5.2, mats.suvBody, 0, 0.78, 0));
    g.add(makeBox(2.05, 0.86, 3.15, mats.suvBody, 0, 1.62, -0.45));
    g.add(makeBox(1.88, 0.56, 0.08, mats.glass, 0, 1.56, 1.14));
    g.add(makeBox(1.88, 0.56, 0.08, mats.glass, 0, 1.56, -2.04));
    g.add(makeBox(2.29, 0.09, 5.0, mats.gold, 0, 0.88, 0));
    // Bullbar bumper
    g.add(makeBox(1.6, 0.36, 0.22, mats.metal, 0, 0.7, 2.65));
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.36, 8);
    rimGeo.rotateZ(Math.PI / 2);
    [[-1.08, 1.62], [1.08, 1.62], [-1.08, -1.62], [1.08, -1.62]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.9 }));
      w.position.set(wx, 0.42, wz);
      const r = new THREE.Mesh(rimGeo, mats.metal);
      r.position.set(wx, 0.42, wz);
      g.add(w, r);
    });
    g.add(makeBox(0.42, 0.16, 0.08, mats.ledLight, -0.68, 0.86, 2.6));
    g.add(makeBox(0.42, 0.16, 0.08, mats.ledLight, 0.68, 0.86, 2.6));
    g.add(makeBox(0.38, 0.14, 0.08, mats.redBeacon, -0.72, 0.9, -2.62));
    g.add(makeBox(0.38, 0.14, 0.08, mats.redBeacon, 0.72, 0.9, -2.62));

    const lBar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.24), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    lBar.position.set(-0.36, 2.1, -0.1);
    const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.24), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    rBar.position.set(0.36, 2.1, -0.1);
    const strobePt = new THREE.PointLight(0x38bdf8, 1.2, 12);
    strobePt.position.set(0, 2.5, 0);
    g.add(lBar, rBar, strobePt);
    suvStrobes.push({ lBar, rBar, strobePt, phase: suvStrobes.length * 1.4 });

    cityGroup.add(g);
    addStaticCol(x - 2.6, x + 2.6, y, y + 2.3, z - 1.35, z + 1.35, 'cover');
  }

  function buildTrafficCar(laneZ, dir, speed, startX) {
    const g = new THREE.Group();
    const isWarm = dir > 0;
    const body = makeBox(3.8, 0.95, 1.75, mats.suvBody, 0, 0.65, 0);
    const cab = makeBox(2.0, 0.65, 1.55, mats.glass, -0.2, 1.35, 0);
    const lightFront = makeBox(0.12, 0.22, 1.4, isWarm ? mats.ledLight : mats.redBeacon, isWarm ? 1.92 : -1.92, 0.65, 0);
    const lightBack = makeBox(0.12, 0.2, 1.4, isWarm ? mats.redBeacon : mats.ledLight, isWarm ? -1.92 : 1.92, 0.65, 0);
    g.add(body, cab, lightFront, lightBack);
    g.position.set(startX, STREET_Y, laneZ);
    cityGroup.add(g);
    trafficCars.push({ group: g, dir, speed });
  }

  function buildCityBuilding(bx, bz, bw, bd, bh, variant) {
    const mat = mats.cityWins[variant % mats.cityWins.length];
    const g = new THREE.Group();
    const lowerH = bh * 0.68;
    const upperH = bh * 0.32;
    const main = new THREE.Mesh(new THREE.BoxGeometry(bw, lowerH, bd), mat);
    main.position.set(0, lowerH / 2, 0);
    g.add(main);
    // Architectural stepped upper setback
    const upper = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, upperH, bd * 0.78), mat);
    upper.position.set(0, lowerH + upperH / 2, 0);
    g.add(upper);
    // Rooftop mechanical crown & glowing trim
    g.add(makeBox(bw * 0.8, 1.1, bd * 0.8, mats.slate, 0, bh + 0.55, 0));
    g.add(makeBox(bw * 0.35, 3.2, bd * 0.35, mats.metal, 0, bh + 2.1, 0));
    if (bh > 80) {
      const spire = makeBox(0.45, 11, 0.45, mats.metal, 0, bh + 8, 0);
      const bcn = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 6), mats.redBeacon);
      bcn.position.set(0, bh + 13.7, 0);
      g.add(spire, bcn);
      cityBeacons.push(bcn);
      // Glowing skyline penthouse neon crown stripe
      const neonCol = variant % 3 === 0 ? 0x38bdf8 : (variant % 3 === 1 ? 0xf5d466 : 0xff5a52);
      const nMat = new THREE.MeshBasicMaterial({ color: neonCol });
      const nStrip = makeBox(bw * 0.8 + 0.35, 0.55, bd * 0.8 + 0.35, nMat, 0, bh - 0.8, 0);
      g.add(nStrip);
      neonSigns.push(nMat);
    }
    // Subtle warm lobby base band
    g.add(makeBox(bw + 0.4, 3.5, bd + 0.4, mats.slate, 0, 1.75, 0));
    g.position.set(bx, -0.6, bz);
    cityGroup.add(g);
  }

  function buildExteriorAndTower() {
    staticColliders = [];
    suvStrobes = [];
    trafficCars = [];
    rooftopBeacons = [];
    cityBeacons = [];
    roofSpinners = [];
    cityGroup = new THREE.Group();
    towerShellGroup = new THREE.Group();

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mats.asphalt);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = STREET_Y - 0.02;
    ground.receiveShadow = true;
    cityGroup.add(ground);

    const plaza = makeBox(68, 0.22, 24, mats.sidewalk, 0, STREET_Y + 0.09, 22, false, true);
    cityGroup.add(plaza);

    // 3 Broad entrance steps with warm gold LED risers
    for (let i = 0; i < 3; i++) {
      const stepH = (i + 1) * 0.2;
      const stepZ = 18.4 - i * 0.85;
      cityGroup.add(makeBox(17, stepH, 0.9, mats.slate, 0, STREET_Y + stepH / 2, stepZ, false, true));
      const strip = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.032, 0.045), mats.goldGlow);
      strip.position.set(0, STREET_Y + stepH, stepZ + 0.44);
      cityGroup.add(strip);
    }

    cityGroup.add(makeBox(34, 0.6, 3.0, mats.slate, 0, -0.3, 15.4, false, true));

    // Lane markings & crosswalk
    const laneMat = new THREE.MeshBasicMaterial({ color: 0xd2dce6 });
    const goldLine = new THREE.MeshBasicMaterial({ color: 0xd4af37 });
    for (let x = -72; x <= 72; x += 8) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.02, 0.24), goldLine);
      dash.position.set(x, STREET_Y + 0.012, 34);
      cityGroup.add(dash);
    }
    for (let z = 27; z <= 41; z += 1.8) {
      const cw = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.02, 0.72), laneMat);
      cw.position.set(0, STREET_Y + 0.012, z);
      cityGroup.add(cw);
    }

    // Parked armored squad SUVs with active dual strobes
    buildTacticalSUV(-9.2, STREET_Y, 37.8, Math.PI * 0.42);
    buildTacticalSUV(9.5, STREET_Y, 38.2, -Math.PI * 0.44);

    // Distant ambient traffic cruising along avenue outside barriers
    buildTrafficCar(49.5, 1, 14, -40);
    buildTrafficCar(49.5, 1, 14, 15);
    buildTrafficCar(53.5, -1, 17, 45);
    buildTrafficCar(53.5, -1, 17, -20);

    // Modern streetlights, soft light pools on wet asphalt, & illuminated security bollards
    streetLights = [];
    const poolGeo = new THREE.CircleGeometry(4.2, 20);
    poolGeo.rotateX(-Math.PI / 2);
    [-16, -8, 8, 16].forEach((lx) => {
      cityGroup.add(makeBox(0.18, 5.4, 0.18, mats.metal, lx, STREET_Y + 2.7, 25.5));
      cityGroup.add(makeBox(0.16, 0.14, 1.6, mats.metal, lx, STREET_Y + 5.3, 26.2));
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.95), mats.ledLight);
      bulb.position.set(lx, STREET_Y + 5.22, 26.75);
      cityGroup.add(bulb);
      // Wet pavement reflection pool beneath streetlamp
      const pool = new THREE.Mesh(poolGeo, mats.lampPool);
      pool.position.set(lx, STREET_Y + 0.025, 26.9);
      cityGroup.add(pool);
      // Soft downward light cone
      const coneGeo = new THREE.ConeGeometry(2.8, 5.2, 12, 1, true);
      coneGeo.translate(0, -2.6, 0);
      const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({
        color: 0xffe4b2, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false
      }));
      cone.position.set(lx, STREET_Y + 5.18, 26.75);
      cityGroup.add(cone);

      cityGroup.add(makeBox(0.28, 0.95, 0.28, mats.metal, lx * 0.65, STREET_Y + 0.56, 22.0));
      const bolRing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.3), mats.goldGlow);
      bolRing.position.set(lx * 0.65, STREET_Y + 0.9, 22.0);
      cityGroup.add(bolRing);
      addStaticCol(lx * 0.65 - 0.22, lx * 0.65 + 0.22, STREET_Y, STREET_Y + 1.1, 21.78, 22.22);
    });

    // Concrete tactical jersey barriers with hazard stripes flanking plaza entry
    [-5.8, 5.8].forEach((bx) => {
      cityGroup.add(makeBox(3.2, 0.92, 0.65, mats.concrete, bx, STREET_Y + 0.46, 31.4));
      cityGroup.add(makeBox(3.22, 0.14, 0.67, mats.hazard, bx, STREET_Y + 0.78, 31.4));
      addStaticCol(bx - 1.65, bx + 1.65, STREET_Y, STREET_Y + 1.0, 31.0, 31.8, 'cover');
    });

    // Architectural concrete planters with glowing rim + layered trees
    [-12, 12].forEach((px) => {
      cityGroup.add(makeBox(4.4, 0.85, 2.7, mats.concrete, px, STREET_Y + 0.55, 19.6));
      cityGroup.add(makeBox(4.45, 0.06, 2.75, mats.goldGlow, px, STREET_Y + 0.94, 19.6));
      cityGroup.add(makeBox(3.8, 0.12, 2.1, mats.sofa, px, STREET_Y + 0.98, 19.6));
      cityGroup.add(makeBox(0.34, 2.2, 0.34, mats.wood, px, STREET_Y + 1.95, 19.6));
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), mats.foliage);
      crown1.position.set(px, STREET_Y + 3.4, 19.6);
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), mats.foliage);
      crown2.position.set(px + 0.55, STREET_Y + 4.1, 19.3);
      cityGroup.add(crown1, crown2);
      addStaticCol(px - 2.25, px + 2.25, STREET_Y, STREET_Y + 1.5, 18.2, 21.0);
    });

    // Grand Double-Height Main Entrance Canopy + Brass Fins + Steel Tension Cables + Downlights
    cityGroup.add(makeBox(19.5, 0.52, 6.6, mats.slate, 0, 4.48, 17.0, true, false));
    cityGroup.add(makeBox(19.2, 0.08, 6.3, mats.glass, 0, 4.78, 17.0));
    cityGroup.add(makeBox(19.6, 0.14, 6.7, mats.gold, 0, 4.16, 17.0));
    for (let fx = -8.5; fx <= 8.5; fx += 2.1) {
      cityGroup.add(makeBox(0.1, 0.24, 6.4, mats.gold, fx, 4.02, 17.0));
    }
    // Recessed warm canopy soffit LED downlights
    [-6, -2, 2, 6].forEach((lx) => {
      cityGroup.add(makeBox(0.45, 0.04, 0.45, mats.ledLight, lx, 4.18, 17.2));
      cityGroup.add(makeBox(0.45, 0.04, 0.45, mats.ledLight, lx, 4.18, 19.0));
    });
    // Diagonal steel tension tie-rods anchoring canopy to skyscraper facade
    [-7.2, 0, 7.2].forEach((rx) => {
      const rod = makeBox(0.08, 0.08, 7.4, mats.mullion, rx, 6.0, 17.0);
      rod.rotation.x = 0.42;
      cityGroup.add(rod);
    });
    [-8.2, 8.2].forEach((cx) => {
      cityGroup.add(makeBox(0.95, 4.5, 0.95, mats.marble, cx, 2.25, 19.4, true, true));
      cityGroup.add(makeBox(0.16, 4.5, 1.0, mats.gold, cx, 2.25, 19.86));
      cityGroup.add(makeBox(0.32, 0.06, 0.32, mats.ledLight, cx, STREET_Y + 0.22, 20.35));
      addStaticCol(cx - 0.52, cx + 0.52, STREET_Y, 4.6, 18.9, 19.95);
    });

    const signTex = tex.makeSignTexture('SECTOR ALPHA', 'TOWER 50 // MAIN ENTRANCE');
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 2.15), new THREE.MeshBasicMaterial({ map: signTex }));
    signMesh.position.set(0, 5.75, 20.14);
    cityGroup.add(signMesh);

    const doorLeft = makeBox(3.1, 3.3, 0.16, mats.glassDoor, -1.58, 1.65, 14.0);
    const doorRight = makeBox(3.1, 3.3, 0.16, mats.glassDoor, 1.58, 1.65, 14.0);
    doorLeft.add(makeBox(0.12, 0.72, 0.24, mats.gold, 1.15, -0.25, 0));
    doorRight.add(makeBox(0.12, 0.72, 0.24, mats.gold, -1.15, -0.25, 0));
    cityGroup.add(doorLeft, doorRight);
    cityGroup.add(makeBox(0.18, 3.38, 0.28, mats.gold, -3.16, 1.68, 14.0));
    cityGroup.add(makeBox(0.18, 3.38, 0.28, mats.gold, 3.16, 1.68, 14.0));
    mainDoors = {
      left: doorLeft, right: doorRight, open: false, progress: 0,
      collider: { minX: -3.2, maxX: 3.2, minY: 0, maxY: 3.4, minZ: 13.8, maxZ: 14.2, tag: 'door', active: true }
    };
    staticColliders.push(mainDoors.collider);

    cityGroup.add(makeBox(12.8, 3.5, 0.38, mats.marble, -9.6, 1.75, 14.0));
    cityGroup.add(makeBox(12.8, 3.5, 0.38, mats.marble, 9.6, 1.75, 14.0));
    cityGroup.add(makeBox(12.8, 0.22, 0.44, mats.gold, -9.6, 3.38, 14.0));
    cityGroup.add(makeBox(12.8, 0.22, 0.44, mats.gold, 9.6, 3.38, 14.0));

    // Stepped multi-tier skyline with varied glass/warm towers & aviation beacons
    const bldgCoords = [
      [-48, 8, 22, 22, 78, 0], [-42, -32, 22, 20, 126, 2], [46, 10, 22, 24, 98, 1],
      [44, -28, 20, 18, 144, 0], [0, -56, 38, 20, 132, 2], [-28, 72, 22, 18, 66, 1],
      [26, 74, 24, 18, 88, 0], [-68, -6, 24, 30, 60, 1], [70, -10, 24, 28, 74, 2],
      [-58, 68, 22, 22, 54, 0], [60, 70, 22, 22, 62, 1], [-18, -74, 22, 22, 158, 0],
      [24, -72, 22, 22, 114, 2], [-74, -52, 26, 26, 98, 1], [74, -56, 26, 26, 108, 0],
      [-94, 18, 28, 28, 86, 2], [94, 20, 28, 28, 96, 1]
    ];
    bldgCoords.forEach(([bx, bz, bw, bd, bh, v]) => buildCityBuilding(bx, bz, bw, bd, bh, v));

    const entLight = new THREE.PointLight(0xffd790, 2.5, 32);
    entLight.position.set(0, 3.8, 17.8);
    cityGroup.add(entLight);

    // Warm double-height lobby interior backlight visible through glass entrance doors
    lobbyGlowLight = new THREE.PointLight(0xffe1a6, 2.0, 24);
    lobbyGlowLight.position.set(0, 2.8, 10.5);
    cityGroup.add(lobbyGlowLight);

    // Hero 50-Story Skyscraper Shell
    const totalH = ROOF_Y + FLOOR_H;
    const shellGeo = new THREE.BoxGeometry(HALF_W * 2 + 0.35, totalH - FLOOR_H, HALF_D * 2 + 0.35);
    const shellMat = mats.facade.clone();
    shellMat.side = THREE.FrontSide;
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.set(0, FLOOR_H + (totalH - FLOOR_H) / 2, 0);
    towerShellGroup.add(shell);

    towerShellGroup.add(makeBox(HALF_W * 2 + 1.0, 0.58, HALF_D * 2 + 1.0, mats.gold, 0, FLOOR_H + 0.1, 0));

    // Vertical structural facade ribs / pilasters running full 50 stories!
    [-10, -4, 4, 10].forEach((px) => {
      towerShellGroup.add(makeBox(0.32, totalH - FLOOR_H, 0.35, mats.slate, px, FLOOR_H + (totalH - FLOOR_H) / 2, HALF_D + 0.25));
      towerShellGroup.add(makeBox(0.32, totalH - FLOOR_H, 0.35, mats.slate, px, FLOOR_H + (totalH - FLOOR_H) / 2, -HALF_D - 0.25));
    });
    [-8, 0, 8].forEach((pz) => {
      towerShellGroup.add(makeBox(0.35, totalH - FLOOR_H, 0.32, mats.slate, HALF_W + 0.25, FLOOR_H + (totalH - FLOOR_H) / 2, pz));
      towerShellGroup.add(makeBox(0.35, totalH - FLOOR_H, 0.32, mats.slate, -HALF_W - 0.25, FLOOR_H + (totalH - FLOOR_H) / 2, pz));
    });

    // Corner Structural Columns + Glowing Gold Accent Ribs
    [
      [-HALF_W - 0.15, -HALF_D - 0.15], [HALF_W + 0.15, -HALF_D - 0.15],
      [-HALF_W - 0.15, HALF_D + 0.15], [HALF_W + 0.15, HALF_D + 0.15]
    ].forEach(([cx, cz]) => {
      towerShellGroup.add(makeBox(1.6, totalH, 1.6, mats.slate, cx, totalH / 2, cz));
      towerShellGroup.add(makeBox(0.22, totalH, 0.22, mats.gold, cx * 1.02, totalH / 2, cz * 1.02));
      // Corner rooftop FAA obstruction beacons
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), mats.redBeacon);
      b.position.set(cx, ROOF_Y + 2.5, cz);
      towerShellGroup.add(b);
      rooftopBeacons.push(b);
    });

    // Mechanical louver sky-lobby bands
    [10, 20, 30, 40, 49].forEach((f) => {
      towerShellGroup.add(makeBox(HALF_W * 2 + 1.25, 0.95, HALF_D * 2 + 1.25, mats.slate, 0, floorBaseY(f), 0));
      towerShellGroup.add(makeBox(HALF_W * 2 + 1.32, 0.16, HALF_D * 2 + 1.32, mats.goldGlow, 0, floorBaseY(f) + 0.5, 0));
    });

    // Crown parapet, illuminated APEX 50 logo signage, diagonal cross-braces & twin aviation spires
    towerShellGroup.add(makeBox(HALF_W * 2 + 1.3, 2.2, HALF_D * 2 + 1.3, mats.slate, 0, ROOF_Y + 0.6, 0));
    towerShellGroup.add(makeBox(HALF_W * 2 + 1.4, 0.28, HALF_D * 2 + 1.4, mats.goldGlow, 0, ROOF_Y + 1.72, 0));
    if (tex.makeLogoTexture) {
      const logoTex = tex.makeLogoTexture('APEX 50', 'GLOBAL COMMAND TOWER');
      const lFront = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true }));
      lFront.position.set(0, ROOF_Y - 3.6, HALF_D + 0.56);
      const lBack = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true }));
      lBack.position.set(0, ROOF_Y - 3.6, -HALF_D - 0.56);
      lBack.rotation.y = Math.PI;
      towerShellGroup.add(lFront, lBack);
    }
    // Crown structural steel frame trusses
    [-HALF_W + 0.2, HALF_W - 0.2].forEach((tx) => {
      const diag1 = makeBox(0.35, 16, 0.35, mats.gold, tx, ROOF_Y - 6, HALF_D + 0.52);
      diag1.rotation.z = 0.22;
      const diag2 = makeBox(0.35, 16, 0.35, mats.gold, tx, ROOF_Y - 6, HALF_D + 0.52);
      diag2.rotation.z = -0.22;
      towerShellGroup.add(diag1, diag2);
    });
    [-10, 10].forEach((sx, idx) => {
      const h = idx === 0 ? 22 : 15;
      towerShellGroup.add(makeBox(0.62, h, 0.62, mats.metal, sx, ROOF_Y + 2 + h / 2, -10));
      towerShellGroup.add(makeBox(1.8, 0.25, 0.25, mats.gold, sx, ROOF_Y + 2 + h * 0.65, -10));
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), mats.redBeacon);
      b.position.set(sx, ROOF_Y + 2.3 + h, -10);
      towerShellGroup.add(b);
      rooftopBeacons.push(b);
    });

    addStaticCol(-34, -32, -2, 6, -20, 44);
    addStaticCol(32, 34, -2, 6, -20, 44);
    addStaticCol(-34, 34, -2, 6, 44, 46);
    addStaticCol(-34, -16, -2, 6, 13.8, 14.2);
    addStaticCol(16, 34, -2, 6, 13.8, 14.2);

    scene.add(cityGroup);
    scene.add(towerShellGroup);
  }

  function addCol(floorObj, minX, maxX, minY, maxY, minZ, maxZ, tag = 'wall') {
    const c = { minX, maxX, minY, maxY, minZ, maxZ, tag, active: true };
    floorObj.colliders.push(c);
    return c;
  }

  function addDoor(floorObj, cx, cz, width, axis, baseY) {
    const pivot = new THREE.Group();
    const h = 2.65;
    const thick = 0.14;
    if (axis === 'x') {
      pivot.position.set(cx - width / 2, baseY, cz);
      pivot.add(makeBox(width - 0.08, h, thick, mats.doorLeaf, width / 2, h / 2, 0));
      pivot.add(makeBox(0.18, 0.08, thick + 0.08, mats.gold, width - 0.3, 1.05, 0));
    } else {
      pivot.position.set(cx, baseY, cz - width / 2);
      pivot.add(makeBox(thick, h, width - 0.08, mats.doorLeaf, 0, h / 2, width / 2));
      pivot.add(makeBox(thick + 0.08, 0.08, 0.18, mats.gold, 0, 1.05, width - 0.3));
    }
    floorObj.group.add(pivot);

    const col = axis === 'x'
      ? addCol(floorObj, cx - width / 2, cx + width / 2, baseY, baseY + h, cz - 0.16, cz + 0.16, 'door')
      : addCol(floorObj, cx - 0.16, cx + 0.16, baseY, baseY + h, cz - width / 2, cz + width / 2, 'door');

    const dObj = { pivot, col, cx, cz, y: baseY, width, open: false, progress: 0, openAngle: Math.PI * 0.48, axis };
    floorObj.doors.push(dObj);
    return dObj;
  }

  function addWallWithDoor(floorObj, baseY, x1, z1, x2, z2, doorOffset, doorW, mat = mats.wall) {
    const h = FLOOR_H;
    const thick = 0.28;
    const isX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    if (isX) {
      const len = Math.abs(x2 - x1);
      const start = Math.min(x1, x2);
      const cz = z1;
      const dStart = doorOffset - doorW / 2;
      const dEnd = doorOffset + doorW / 2;
      if (dStart > 0.1) {
        floorObj.group.add(makeBox(dStart, h, thick, mat, start + dStart / 2, baseY + h / 2, cz));
        addCol(floorObj, start, start + dStart, baseY, baseY + h, cz - thick / 2, cz + thick / 2);
      }
      if (len - dEnd > 0.1) {
        const rw = len - dEnd;
        floorObj.group.add(makeBox(rw, h, thick, mat, start + dEnd + rw / 2, baseY + h / 2, cz));
        addCol(floorObj, start + dEnd, start + len, baseY, baseY + h, cz - thick / 2, cz + thick / 2);
      }
      const hdrH = h - 2.65;
      floorObj.group.add(makeBox(doorW, hdrH, thick, mat, start + doorOffset, baseY + 2.65 + hdrH / 2, cz));
      addDoor(floorObj, start + doorOffset, cz, doorW, 'x', baseY);
    } else {
      const len = Math.abs(z2 - z1);
      const start = Math.min(z1, z2);
      const cx = x1;
      const dStart = doorOffset - doorW / 2;
      const dEnd = doorOffset + doorW / 2;
      if (dStart > 0.1) {
        floorObj.group.add(makeBox(thick, h, dStart, mat, cx, baseY + h / 2, start + dStart / 2));
        addCol(floorObj, cx - thick / 2, cx + thick / 2, baseY, baseY + h, start, start + dStart);
      }
      if (len - dEnd > 0.1) {
        const rw = len - dEnd;
        floorObj.group.add(makeBox(thick, h, rw, mat, cx, baseY + h / 2, start + dEnd + rw / 2));
        addCol(floorObj, cx - thick / 2, cx + thick / 2, baseY, baseY + h, start + dEnd, start + len);
      }
      const hdrH = h - 2.65;
      floorObj.group.add(makeBox(thick, hdrH, doorW, mat, cx, baseY + 2.65 + hdrH / 2, start + doorOffset));
      addDoor(floorObj, cx, start + doorOffset, doorW, 'z', baseY);
    }
  }

  function addDesk(floorObj, baseY, x, z, rot = 0, w = 2.1, d = 0.95) {
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.rotation.y = rot;
    g.add(makeBox(w, 0.08, d, mats.wood, 0, 0.75, 0));
    g.add(makeBox(0.1, 0.74, d - 0.1, mats.metal, -w / 2 + 0.1, 0.37, 0));
    g.add(makeBox(0.1, 0.74, d - 0.1, mats.metal, w / 2 - 0.1, 0.37, 0));
    g.add(makeBox(w * 0.25, 0.05, 0.05, mats.metal, 0, 0.81, -d * 0.2));
    g.add(makeBox(0.62, 0.38, 0.04, mats.metal, 0, 1.02, -d * 0.2));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), mats.monitor);
    scr.position.set(0, 1.02, -d * 0.2 + 0.025);
    g.add(scr);
    // Decorative office chair behind desk
    g.add(makeBox(0.5, 0.08, 0.48, mats.chairMat, 0, 0.48, d * 0.65));
    g.add(makeBox(0.48, 0.52, 0.08, mats.chairMat, 0, 0.76, d * 0.88));
    g.add(makeBox(0.08, 0.46, 0.08, mats.metal, 0, 0.24, d * 0.65));
    floorObj.group.add(g);
    const hw = rot === 0 ? w / 2 : d / 2;
    const hd = rot === 0 ? d / 2 : w / 2;
    addCol(floorObj, x - hw, x + hw, baseY, baseY + 1.05, z - hd, z + hd, 'cover');
    floorObj.coverPoints.push({ x, z: z + hd + 0.9, floor: floorObj.floor });
  }

  function addIndoorPlant(floorObj, baseY, x, z) {
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.add(makeBox(0.65, 0.62, 0.65, mats.slate, 0, 0.31, 0));
    g.add(makeBox(0.68, 0.06, 0.68, mats.gold, 0, 0.62, 0));
    g.add(makeBox(0.12, 0.95, 0.12, mats.wood, 0, 1.05, 0));
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), mats.foliage);
    crown.position.set(0, 1.65, 0);
    g.add(crown);
    floorObj.group.add(g);
  }

  function addCoverBlock(floorObj, baseY, x, z, w, h, d, mat = mats.wallDark) {
    floorObj.group.add(makeBox(w, h, d, mat, x, baseY + h / 2, z));
    addCol(floorObj, x - w / 2, x + w / 2, baseY, baseY + h, z - d / 2, z + d / 2, 'cover');
    floorObj.coverPoints.push({ x: x + (x < 0 ? w / 2 + 0.9 : -w / 2 - 0.9), z, floor: floorObj.floor });
  }

  function buildStairwell(floorObj, f, baseY) {
    const g = floorObj.group;
    g.add(makeBox(STAIR_HALF_W * 2 + 0.4, FLOOR_H, 0.3, mats.wallDark, 0, baseY + FLOOR_H / 2, STAIR_Z_BACK - 0.15));
    addCol(floorObj, -STAIR_HALF_W - 0.3, STAIR_HALF_W + 0.3, baseY, baseY + FLOOR_H, STAIR_Z_BACK - 0.3, STAIR_Z_BACK);

    g.add(makeBox(0.3, FLOOR_H, 7.5, mats.wallDark, -STAIR_HALF_W - 0.15, baseY + FLOOR_H / 2, -9.8));
    addCol(floorObj, -STAIR_HALF_W - 0.3, -STAIR_HALF_W, baseY, baseY + FLOOR_H, STAIR_Z_BACK - 0.3, STAIR_Z_ENTRY);

    g.add(makeBox(0.3, FLOOR_H, 7.5, mats.wallDark, STAIR_HALF_W + 0.15, baseY + FLOOR_H / 2, -9.8));
    addCol(floorObj, STAIR_HALF_W, STAIR_HALF_W + 0.3, baseY, baseY + FLOOR_H, STAIR_Z_BACK - 0.3, STAIR_Z_ENTRY);

    g.add(makeBox(0.2, 1.05, FLIGHT_LEN, mats.railGlass, 0, baseY + 1.75, (STAIR_Z_ENTRY + STAIR_Z_MID) / 2));
    g.add(makeBox(0.18, 0.08, FLIGHT_LEN, mats.gold, 0, baseY + 2.3, (STAIR_Z_ENTRY + STAIR_Z_MID) / 2));
    addCol(floorObj, -0.32, 0.32, baseY, baseY + FLOOR_H, STAIR_Z_MID, STAIR_Z_ENTRY, 'rail');

    const slopeLen = Math.sqrt(FLIGHT_LEN * FLIGHT_LEN + (FLOOR_H / 2) * (FLOOR_H / 2));
    const slopeAng = Math.atan2(FLOOR_H / 2, FLIGHT_LEN);

    const fA = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.22, slopeLen), mats.stair);
    fA.position.set(-2.45, baseY + FLOOR_H * 0.25 - 0.11, (STAIR_Z_ENTRY + STAIR_Z_MID) / 2);
    fA.rotation.x = slopeAng;
    g.add(fA);

    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sz = STAIR_Z_ENTRY - t * FLIGHT_LEN;
      const sy = baseY + t * (FLOOR_H / 2);
      g.add(makeBox(3.95, 0.032, 0.065, mats.stairGlow, -2.45, sy + 0.02, sz));
    }

    g.add(makeBox(STAIR_HALF_W * 2, 0.24, STAIR_Z_MID - STAIR_Z_BACK + 0.1, mats.slate, 0, baseY + FLOOR_H / 2 - 0.12, (STAIR_Z_MID + STAIR_Z_BACK) / 2));
    g.add(makeBox(STAIR_HALF_W * 2 - 0.2, 0.04, 0.08, mats.goldGlow, 0, baseY + FLOOR_H / 2 + 0.02, STAIR_Z_MID - 0.05));

    const fB = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.22, slopeLen), mats.stair);
    fB.position.set(2.45, baseY + FLOOR_H * 0.75 - 0.11, (STAIR_Z_ENTRY + STAIR_Z_MID) / 2);
    fB.rotation.x = -slopeAng;
    g.add(fB);

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sz = STAIR_Z_MID + t * FLIGHT_LEN;
      const sy = baseY + FLOOR_H / 2 + t * (FLOOR_H / 2);
      g.add(makeBox(3.95, 0.032, 0.065, mats.stairGlow, 2.45, sy + 0.02, sz));
    }

    [-4.3, 4.3].forEach((sx) => {
      g.add(makeBox(0.08, 0.42, 0.22, mats.goldGlow, sx, baseY + FLOOR_H * 0.5 + 1.5, -12.0));
    });

    const nextLbl = f + 1 === MAX_FLOOR ? 'ROOF' : `F${String(f + 1).padStart(2, '0')}`;
    const sTex = tex.makeSignTexture(`▲ ${nextLbl}`, `STAIRS • FROM F${String(f).padStart(2, '0')}`);
    const sMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshBasicMaterial({ map: sTex }));
    sMesh.position.set(-2.45, baseY + 2.95, STAIR_Z_ENTRY + 0.22);
    g.add(sMesh);

    // Glowing green architectural EXIT sign & fire extinguisher safety cabinet beside stairwell entry
    const exSign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.42), mats.exitSign);
    exSign.position.set(0.0, baseY + 3.0, STAIR_Z_ENTRY + 0.24);
    g.add(exSign);

    const feCab = makeBox(0.42, 0.72, 0.16, mats.fireRed, -STAIR_HALF_W - 0.55, baseY + 1.15, STAIR_Z_ENTRY + 0.18);
    const feGlass = makeBox(0.28, 0.42, 0.04, mats.glass, -STAIR_HALF_W - 0.55, baseY + 1.18, STAIR_Z_ENTRY + 0.27);
    g.add(feCab, feGlass);

    g.add(makeBox(5.2, 0.06, 0.28, mats.ledLight, 0, baseY + FLOOR_H - 0.08, -12.0));
  }

  function buildFloor(f) {
    const baseY = floorBaseY(f);
    const group = new THREE.Group();
    const floorObj = {
      floor: f, baseY, group, colliders: [], doors: [],
      enemySpawns: [], coverPoints: [], supply: null
    };

    if (f === MAX_FLOOR) {
      buildRooftop(floorObj, baseY);
      scene.add(group);
      loadedFloors.set(f, floorObj);
      return floorObj;
    }

    const floorMat = f === 1 ? mats.lobbyFloor : mats.officeFloor;
    group.add(makeBox(HALF_W * 2, 0.22, HALF_D - STAIR_Z_ENTRY, floorMat, 0, baseY - 0.11, (HALF_D + STAIR_Z_ENTRY) / 2));
    group.add(makeBox(HALF_W - STAIR_HALF_W, 0.22, STAIR_Z_ENTRY + HALF_D, floorMat, -(HALF_W + STAIR_HALF_W) / 2, baseY - 0.11, (STAIR_Z_ENTRY - HALF_D) / 2));
    group.add(makeBox(HALF_W - STAIR_HALF_W, 0.22, STAIR_Z_ENTRY + HALF_D, floorMat, (HALF_W + STAIR_HALF_W) / 2, baseY - 0.11, (STAIR_Z_ENTRY - HALF_D) / 2));

    group.add(makeBox(HALF_W * 2, 0.18, HALF_D - STAIR_Z_ENTRY, mats.ceiling, 0, baseY + FLOOR_H - 0.09, (HALF_D + STAIR_Z_ENTRY) / 2));
    group.add(makeBox(HALF_W - STAIR_HALF_W, 0.18, STAIR_Z_ENTRY + HALF_D, mats.ceiling, -(HALF_W + STAIR_HALF_W) / 2, baseY + FLOOR_H - 0.09, (STAIR_Z_ENTRY - HALF_D) / 2));
    group.add(makeBox(HALF_W - STAIR_HALF_W, 0.18, STAIR_Z_ENTRY + HALF_D, mats.ceiling, (HALF_W + STAIR_HALF_W) / 2, baseY + FLOOR_H - 0.09, (STAIR_Z_ENTRY - HALF_D) / 2));

    // Perimeter glass walls + luxury window sills + gold trim baseboard
    group.add(makeBox(0.15, FLOOR_H - 0.4, HALF_D * 2, mats.glass, -HALF_W + 0.08, baseY + FLOOR_H / 2, 0));
    group.add(makeBox(0.32, 0.55, HALF_D * 2, mats.slate, -HALF_W + 0.14, baseY + 0.275, 0));
    group.add(makeBox(0.34, 0.06, HALF_D * 2, mats.gold, -HALF_W + 0.15, baseY + 0.56, 0));
    addCol(floorObj, -HALF_W - 0.3, -HALF_W + 0.2, baseY, baseY + FLOOR_H, -HALF_D, HALF_D);

    group.add(makeBox(0.15, FLOOR_H - 0.4, HALF_D * 2, mats.glass, HALF_W - 0.08, baseY + FLOOR_H / 2, 0));
    group.add(makeBox(0.32, 0.55, HALF_D * 2, mats.slate, HALF_W - 0.14, baseY + 0.275, 0));
    group.add(makeBox(0.34, 0.06, HALF_D * 2, mats.gold, HALF_W - 0.15, baseY + 0.56, 0));
    addCol(floorObj, HALF_W - 0.2, HALF_W + 0.3, baseY, baseY + FLOOR_H, -HALF_D, HALF_D);

    group.add(makeBox(HALF_W * 2, FLOOR_H - 0.4, 0.2, mats.glass, 0, baseY + FLOOR_H / 2, -HALF_D + 0.1));
    group.add(makeBox(HALF_W * 2, 0.55, 0.32, mats.slate, 0, baseY + 0.275, -HALF_D + 0.14));
    group.add(makeBox(HALF_W * 2, 0.06, 0.34, mats.gold, 0, baseY + 0.56, -HALF_D + 0.15));
    addCol(floorObj, -HALF_W, HALF_W, baseY, baseY + FLOOR_H, -HALF_D - 0.3, -HALF_D + 0.2);

    if (f > 1) {
      group.add(makeBox(HALF_W * 2, FLOOR_H - 0.4, 0.2, mats.glass, 0, baseY + FLOOR_H / 2, HALF_D - 0.1));
      group.add(makeBox(HALF_W * 2, 0.55, 0.32, mats.slate, 0, baseY + 0.275, HALF_D - 0.14));
      group.add(makeBox(HALF_W * 2, 0.06, 0.34, mats.gold, 0, baseY + 0.56, HALF_D - 0.15));
      addCol(floorObj, -HALF_W, HALF_W, baseY, baseY + FLOOR_H, HALF_D - 0.2, HALF_D + 0.3);
    } else {
      addCol(floorObj, -HALF_W, -3.2, baseY, baseY + FLOOR_H, HALF_D - 0.3, HALF_D + 0.25);
      addCol(floorObj, 3.2, HALF_W, baseY, baseY + FLOOR_H, HALF_D - 0.3, HALF_D + 0.25);
    }

    [-HALF_W + 0.2, HALF_W - 0.2].forEach((px) => {
      for (let pz = -12; pz <= 12; pz += 3.0) {
        const isMain = Math.abs(pz % 6) < 0.1;
        group.add(makeBox(isMain ? 0.36 : 0.12, FLOOR_H, isMain ? 0.36 : 0.12, mats.mullion, px, baseY + FLOOR_H / 2, pz));
      }
    });
    for (let mx = -14; mx <= 14; mx += 4.0) {
      group.add(makeBox(0.12, FLOOR_H, 0.14, mats.mullion, mx, baseY + FLOOR_H / 2, -HALF_D + 0.14));
      if (f > 1) group.add(makeBox(0.12, FLOOR_H, 0.14, mats.mullion, mx, baseY + FLOOR_H / 2, HALF_D - 0.14));
    }

    // Overhead structural steel ceiling beams & gold floor guide strip
    [-3.5, 4.0, 10.2].forEach((bz) => {
      group.add(makeBox(HALF_W * 2 - 0.6, 0.16, 0.24, mats.slate, 0, baseY + FLOOR_H - 0.22, bz));
    });
    group.add(makeBox(0.16, 0.015, 16.5, mats.gold, -2.45, baseY + 0.012, 2.2));

    // Recessed framed ceiling light fixtures with subtle inner diffuser glow
    [-8, 0, 8].forEach((lx) => {
      [-2, 5.5, 11].forEach((lz) => {
        group.add(makeBox(0.42, 0.07, 3.7, mats.mullion, lx, baseY + FLOOR_H - 0.18, lz));
        group.add(makeBox(0.28, 0.04, 3.45, mats.ledLight, lx, baseY + FLOOR_H - 0.22, lz));
      });
    });

    buildStairwell(floorObj, f, baseY);

    const fTex = tex.makeSignTexture(`FLOOR ${String(f).padStart(2, '0')}`, getFloorName(f));
    const fExitPlaque = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: fTex }));
    fExitPlaque.position.set(2.45, baseY + 2.95, STAIR_Z_ENTRY + 0.22);
    group.add(fExitPlaque);

    const layoutType = f === 1 ? 0 : (f === 49 ? 5 : ((f - 2) % 4) + 1);

    if (layoutType === 0) {
      addCoverBlock(floorObj, baseY, 7.2, 3.0, 4.8, 1.15, 1.2, mats.wood);
      group.add(makeBox(4.6, 0.08, 1.22, mats.gold, 7.2, baseY + 1.18, 3.0));
      [[-5.5, 7.5], [5.5, 7.5], [-5.5, -0.5], [5.5, -0.5]].forEach(([px, pz]) => {
        group.add(makeBox(1.1, FLOOR_H, 1.1, mats.slate, px, baseY + FLOOR_H / 2, pz));
        group.add(makeBox(1.18, 0.14, 1.18, mats.gold, px, baseY + 0.14, pz));
        group.add(makeBox(1.18, 0.14, 1.18, mats.gold, px, baseY + FLOOR_H - 0.28, pz));
        addCol(floorObj, px - 0.6, px + 0.6, baseY, baseY + FLOOR_H, pz - 0.6, pz + 0.6, 'pillar');
      });
      addWallWithDoor(floorObj, baseY, -7.8, 1.5, -7.8, 11.5, 4.8, 1.9, mats.wall);
      addDesk(floorObj, baseY, -11.8, 6.2, Math.PI / 2);
      addIndoorPlant(floorObj, baseY, -13.8, 12.2);
      addIndoorPlant(floorObj, baseY, 13.8, 12.2);
      addCoverBlock(floorObj, baseY, -3.2, 9.2, 1.6, 0.95, 1.1, mats.concrete);
      addCoverBlock(floorObj, baseY, 3.2, 9.2, 1.6, 0.95, 1.1, mats.concrete);

      floorObj.enemySpawns = [
        { x: -11.0, z: 4.5, patrol: { x: -11.0, z: 9.0 } },
        { x: 9.5, z: 1.5, patrol: { x: 10.5, z: 6.5 } },
        { x: 0.0, z: 0.5, patrol: { x: -4.2, z: -2.0 } }
      ];
    } else if (layoutType === 1) {
      addWallWithDoor(floorObj, baseY, -5.2, -3.2, -5.2, 12.8, 4.5, 2.0, mats.wall);
      addWallWithDoor(floorObj, baseY, 5.2, -3.2, 5.2, 12.8, 11.0, 2.0, mats.wall);
      group.add(makeBox(10.4, FLOOR_H, 0.24, mats.wall, -10.5, baseY + FLOOR_H / 2, 5.0));
      addCol(floorObj, -15.8, -5.2, baseY, baseY + FLOOR_H, 4.85, 5.15);
      group.add(makeBox(10.4, FLOOR_H, 0.24, mats.wall, 10.5, baseY + FLOOR_H / 2, 4.2));
      addCol(floorObj, 5.2, 15.8, baseY, baseY + FLOOR_H, 4.05, 4.35);

      addDesk(floorObj, baseY, -10.8, 0.8, 0);
      addDesk(floorObj, baseY, -10.8, 9.2, 0);
      addDesk(floorObj, baseY, 10.8, 0.4, 0);
      addDesk(floorObj, baseY, 10.8, 8.8, 0);
      addIndoorPlant(floorObj, baseY, -14.2, 12.4);
      addIndoorPlant(floorObj, baseY, 14.2, 12.4);
      addCoverBlock(floorObj, baseY, -2.9, 6.2, 1.3, 1.05, 0.9, mats.wallDark);
      addCoverBlock(floorObj, baseY, 2.9, 1.8, 1.3, 1.05, 0.9, mats.wallDark);

      floorObj.enemySpawns = [
        { x: -10.5, z: 2.6, patrol: { x: -7.5, z: 2.6 } },
        { x: 10.5, z: 6.4, patrol: { x: 7.5, z: 9.8 } },
        { x: 0.4, z: 8.8, patrol: { x: -1.8, z: 4.5 } },
        { x: 11.2, z: -1.2, patrol: { x: 8.5, z: 2.2 } }
      ];
    } else if (layoutType === 2) {
      [[-7.5, 0], [7.5, 0], [-7.5, 7.5], [7.5, 7.5]].forEach(([px, pz]) => {
        group.add(makeBox(0.95, FLOOR_H, 0.95, mats.slate, px, baseY + FLOOR_H / 2, pz));
        group.add(makeBox(1.02, 0.12, 1.02, mats.gold, px, baseY + 0.12, pz));
        addCol(floorObj, px - 0.52, px + 0.52, baseY, baseY + FLOOR_H, pz - 0.52, pz + 0.52, 'pillar');
      });
      addDesk(floorObj, baseY, -11.5, 2.2, 0, 2.4, 1.1);
      addDesk(floorObj, baseY, -11.5, 9.6, 0, 2.4, 1.1);
      addDesk(floorObj, baseY, 11.5, 2.2, 0, 2.4, 1.1);
      addDesk(floorObj, baseY, 11.5, 9.6, 0, 2.4, 1.1);
      addCoverBlock(floorObj, baseY, -3.5, 3.8, 1.8, 1.1, 0.85, mats.metal);
      addCoverBlock(floorObj, baseY, 3.5, 3.8, 1.8, 1.1, 0.85, mats.metal);
      addCoverBlock(floorObj, baseY, 0, 10.6, 2.6, 1.05, 0.9, mats.wallDark);

      floorObj.enemySpawns = [
        { x: -10.2, z: 5.5, patrol: { x: -6.2, z: 9.8 } },
        { x: 10.2, z: 5.5, patrol: { x: 6.2, z: 1.5 } },
        { x: -3.2, z: 11.2, patrol: { x: 3.4, z: 11.2 } },
        { x: 9.2, z: 11.2, patrol: { x: 12.0, z: 7.5 } }
      ];
    } else if (layoutType === 3) {
      [-12.2, -8.8, 8.8, 12.2].forEach((rx) => {
        [1.2, 6.2, 10.5].forEach((rz) => {
          group.add(makeBox(1.2, 2.35, 3.0, mats.server, rx, baseY + 1.18, rz));
          group.add(makeBox(1.24, 0.08, 3.04, mats.blueBeacon, rx, baseY + 2.36, rz));
          addCol(floorObj, rx - 0.65, rx + 0.65, baseY, baseY + 2.4, rz - 1.55, rz + 1.55, 'cover');
        });
      });
      addWallWithDoor(floorObj, baseY, -5.0, 2.2, 5.0, 2.2, 5.0, 2.2, mats.wallDark);
      addCoverBlock(floorObj, baseY, -3.4, 8.6, 1.5, 1.15, 1.0, mats.metal);
      addCoverBlock(floorObj, baseY, 3.4, 8.6, 1.5, 1.15, 1.0, mats.metal);

      floorObj.enemySpawns = [
        { x: -10.5, z: 4.0, patrol: { x: -10.5, z: 8.6 } },
        { x: 10.5, z: 4.0, patrol: { x: 10.5, z: 8.6 } },
        { x: 0.0, z: 6.2, patrol: { x: -3.2, z: 10.2 } },
        { x: 6.5, z: -0.5, patrol: { x: 11.5, z: -0.5 } }
      ];
    } else {
      addWallWithDoor(floorObj, baseY, -6.2, -2.5, -6.2, 12.8, 6.2, 2.1, mats.wallDark);
      addWallWithDoor(floorObj, baseY, 6.2, -2.5, 6.2, 12.8, 9.2, 2.1, mats.wallDark);
      addCoverBlock(floorObj, baseY, -11.0, 5.5, 3.0, 0.85, 5.2, mats.wood);
      addCoverBlock(floorObj, baseY, 11.0, 4.5, 2.8, 0.9, 1.3, mats.sofa);
      addCoverBlock(floorObj, baseY, 11.0, 8.5, 2.8, 0.9, 1.3, mats.sofa);
      addIndoorPlant(floorObj, baseY, -14.2, 12.4);
      addIndoorPlant(floorObj, baseY, 14.2, 12.4);
      addCoverBlock(floorObj, baseY, -2.9, 4.8, 1.6, 1.12, 0.8, mats.slate);
      addCoverBlock(floorObj, baseY, 2.9, 8.2, 1.6, 1.12, 0.8, mats.slate);
      if (layoutType === 5) {
        addCoverBlock(floorObj, baseY, 0, 11.2, 3.8, 1.18, 0.9, mats.metal);
      }

      floorObj.enemySpawns = [
        { x: -10.8, z: 1.0, patrol: { x: -8.5, z: 10.5 } },
        { x: 10.8, z: 2.0, patrol: { x: 11.2, z: 10.8 } },
        { x: 0.0, z: 9.8, patrol: { x: 3.4, z: 6.2 } },
        { x: -2.2, z: 2.4, patrol: { x: 2.6, z: 1.8 } },
        { x: 9.5, z: -1.4, patrol: { x: 13.0, z: -1.4 } }
      ];
    }

    if (f >= 10 && f < 49 && floorObj.enemySpawns.length < 5) {
      floorObj.enemySpawns.push({ x: -12.0, z: 11.4, patrol: { x: -7.5, z: 11.4 } });
    }
    if (f >= 28 && f < 49 && floorObj.enemySpawns.length < 6) {
      floorObj.enemySpawns.push({ x: 12.2, z: 11.4, patrol: { x: 7.5, z: 11.4 } });
    }

    if (f === 1 || f % 2 === 0 || f === 49) {
      const sx = -13.2, sz = -11.0;
      const cg = new THREE.Group();
      cg.position.set(sx, baseY, sz);
      cg.add(makeBox(1.18, 0.65, 0.74, mats.crateMat, 0, 0.33, 0));
      cg.add(makeBox(1.22, 0.08, 0.78, mats.goldGlow, 0, 0.64, 0));
      const cRing = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.85, 20),
        new THREE.MeshBasicMaterial({ color: 0xf5d466, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
      );
      cRing.rotation.x = -Math.PI / 2;
      cRing.position.y = 0.03;
      cg.add(cRing);
      group.add(cg);
      floorObj.supply = { x: sx, y: baseY, z: sz, mesh: cg, used: false };
    }

    scene.add(group);
    loadedFloors.set(f, floorObj);
    return floorObj;
  }

  function buildRooftop(floorObj, baseY) {
    const g = floorObj.group;
    g.add(makeBox(HALF_W * 2, 0.3, HALF_D - STAIR_Z_ENTRY, mats.concrete, 0, baseY - 0.15, (HALF_D + STAIR_Z_ENTRY) / 2));
    g.add(makeBox(HALF_W - STAIR_HALF_W, 0.3, STAIR_Z_ENTRY + HALF_D, mats.concrete, -(HALF_W + STAIR_HALF_W) / 2, baseY - 0.15, (STAIR_Z_ENTRY - HALF_D) / 2));
    g.add(makeBox(HALF_W - STAIR_HALF_W, 0.3, STAIR_Z_ENTRY + HALF_D, mats.concrete, (HALF_W + STAIR_HALF_W) / 2, baseY - 0.15, (STAIR_Z_ENTRY - HALF_D) / 2));

    const pH = 1.25;
    g.add(makeBox(HALF_W * 2, pH, 0.45, mats.slate, 0, baseY + pH / 2, HALF_D - 0.22));
    g.add(makeBox(HALF_W * 2, 0.08, 0.48, mats.goldGlow, 0, baseY + pH + 0.04, HALF_D - 0.22));
    addCol(floorObj, -HALF_W, HALF_W, baseY, baseY + 3, HALF_D - 0.5, HALF_D + 0.5);
    g.add(makeBox(HALF_W * 2, pH, 0.45, mats.slate, 0, baseY + pH / 2, -HALF_D + 0.22));
    g.add(makeBox(HALF_W * 2, 0.08, 0.48, mats.goldGlow, 0, baseY + pH + 0.04, -HALF_D + 0.22));
    addCol(floorObj, -HALF_W, HALF_W, baseY, baseY + 3, -HALF_D - 0.5, -HALF_D + 0.5);
    g.add(makeBox(0.45, pH, HALF_D * 2, mats.slate, -HALF_W + 0.22, baseY + pH / 2, 0));
    g.add(makeBox(0.48, 0.08, HALF_D * 2, mats.goldGlow, -HALF_W + 0.22, baseY + pH + 0.04, 0));
    addCol(floorObj, -HALF_W - 0.5, -HALF_W + 0.5, baseY, baseY + 3, -HALF_D, HALF_D);
    g.add(makeBox(0.45, pH, HALF_D * 2, mats.slate, HALF_W - 0.22, baseY + pH / 2, 0));
    g.add(makeBox(0.48, 0.08, HALF_D * 2, mats.goldGlow, HALF_W - 0.22, baseY + pH + 0.04, 0));
    addCol(floorObj, HALF_W - 0.5, HALF_W + 0.5, baseY, baseY + 3, -HALF_D, HALF_D);

    // Penthouse stairwell housing
    g.add(makeBox(STAIR_HALF_W * 2 + 0.6, 3.6, 0.4, mats.slate, 0, baseY + 1.8, STAIR_Z_BACK - 0.2));
    g.add(makeBox(0.4, 3.6, 7.6, mats.slate, -STAIR_HALF_W - 0.2, baseY + 1.8, -9.8));
    g.add(makeBox(0.4, 3.6, 7.6, mats.slate, STAIR_HALF_W + 0.2, baseY + 1.8, -9.8));
    g.add(makeBox(STAIR_HALF_W * 2 + 0.8, 0.3, 7.8, mats.slate, 0, baseY + 3.6, -9.8));
    g.add(makeBox(STAIR_HALF_W * 2 + 0.86, 0.08, 7.86, mats.goldGlow, 0, baseY + 3.75, -9.8));
    addCol(floorObj, -STAIR_HALF_W - 0.4, -STAIR_HALF_W, baseY, baseY + 3.6, STAIR_Z_BACK - 0.4, STAIR_Z_ENTRY);
    addCol(floorObj, STAIR_HALF_W, STAIR_HALF_W + 0.4, baseY, baseY + 3.6, STAIR_Z_BACK - 0.4, STAIR_Z_ENTRY);
    addCol(floorObj, -STAIR_HALF_W - 0.4, STAIR_HALF_W + 0.4, baseY, baseY + 3.6, STAIR_Z_BACK - 0.4, STAIR_Z_BACK);

    // Rotating satellite radar dish & comms mast
    const mast = makeBox(0.3, 5.4, 0.3, mats.metal, 11.8, baseY + 2.7, -10.5);
    const dishPivot = new THREE.Group();
    dishPivot.position.set(11.8, baseY + 4.7, -10.5);
    const dish = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.65, 14, 1, true), mats.metal);
    dish.rotation.x = Math.PI * 0.35;
    dish.position.set(0, 0, 0.55);
    dishPivot.add(dish);
    g.add(mast, dishPivot);
    roofSpinners.push({ obj: dishPivot, speed: 0.75 });

    // Rooftop illuminated wind-sock pole opposite radar mast
    g.add(makeBox(0.14, 4.2, 0.14, mats.mullion, -12.6, baseY + 2.1, -10.8));
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.85, 8, 1, true), mats.fireRed);
    sock.rotation.z = Math.PI / 2 - 0.12;
    sock.position.set(-11.7, baseY + 4.0, -10.8);
    g.add(sock);

    // Rooftop HVAC units with hazard stripes & animated spinning exhaust fans
    [-10.8, 10.8].forEach((hx) => {
      addCoverBlock(floorObj, baseY, hx, 2.5, 3.6, 1.9, 5.0, mats.metal);
      g.add(makeBox(3.64, 0.18, 5.04, mats.hazard, hx, baseY + 0.18, 2.5));
      const fan = new THREE.Group();
      fan.position.set(hx, baseY + 1.96, 2.5);
      fan.add(makeBox(2.2, 0.05, 0.28, mats.slate, 0, 0, 0));
      fan.add(makeBox(0.28, 0.05, 2.2, mats.slate, 0, 0, 0));
      g.add(fan);
      roofSpinners.push({ obj: fan, speed: hx < 0 ? 4.8 : -4.2 });
    });

    const rTex = tex.makeSignTexture('FLOOR 50 • ROOF', 'EXTRACTION HELIPAD');
    const rSign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: rTex }));
    rSign.position.set(0, baseY + 4.35, STAIR_Z_ENTRY + 0.1);
    g.add(rSign);

    const pad = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), mats.helipad);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, baseY + 0.04, 5.2);
    g.add(pad);

    extractionRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.65, 42),
      new THREE.MeshBasicMaterial({ color: 0xf2cf5a, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    extractionRing.rotation.x = -Math.PI / 2;
    extractionRing.position.set(0, baseY + 0.07, 5.2);
    g.add(extractionRing);

    extractionLight = new THREE.PointLight(0xf5d466, 2.0, 26);
    extractionLight.position.set(0, baseY + 3.4, 5.2);
    g.add(extractionLight);

    [[-5.2, 0.0], [5.2, 0.0], [-5.2, 10.4], [5.2, 10.4]].forEach(([bx, bz]) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.28, 10), mats.goldGlow);
      b.position.set(bx, baseY + 0.14, bz);
      g.add(b);
    });

    addCoverBlock(floorObj, baseY, -10.2, 9.8, 2.6, 1.25, 2.0, mats.slate);
    addCoverBlock(floorObj, baseY, 10.2, 9.8, 2.6, 1.25, 2.0, mats.slate);

    floorObj.enemySpawns = [
      { x: -7.5, z: 5.5, patrol: { x: -7.5, z: 10.0 }, heavy: true },
      { x: 7.5, z: 5.5, patrol: { x: 7.5, z: 10.0 }, heavy: true },
      { x: 0.0, z: 11.2, patrol: { x: -4.2, z: 11.2 }, heavy: true },
      { x: 4.0, z: 1.5, patrol: { x: -4.0, z: 1.5 }, commander: true }
    ];
  }

  function disposeFloor(floorObj) {
    if (floorObj.floor === MAX_FLOOR) roofSpinners = [];
    floorObj.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    scene.remove(floorObj.group);
  }

  function streamFloorsAround(curFloor) {
    const keep = new Set();
    const center = Math.max(1, Math.min(MAX_FLOOR, curFloor));
    for (let f = Math.max(1, center - 1); f <= Math.min(MAX_FLOOR, center + 1); f++) {
      keep.add(f);
      if (!loadedFloors.has(f)) buildFloor(f);
    }
    for (const [f, obj] of loadedFloors.entries()) {
      if (!keep.has(f)) {
        disposeFloor(obj);
        loadedFloors.delete(f);
      }
    }
  }

  function getLoadedFloor(f) { return loadedFloors.get(f) || null; }

  function getFloorMapData(f) {
    const fl = loadedFloors.get(f);
    if (!fl) return null;
    return {
      floor: f,
      colliders: fl.colliders,
      supply: fl.supply && !fl.supply.used ? fl.supply : null,
      stairsPos: f < MAX_FLOOR ? { x: -2.45, z: STAIR_Z_ENTRY + 0.5 } : null,
      extractPos: f === MAX_FLOOR ? { x: 0, z: 5.2 } : null
    };
  }

  function getAllColliders(nearY) {
    const list = staticColliders.slice();
    for (const obj of loadedFloors.values()) {
      if (Math.abs(obj.baseY - nearY) < FLOOR_H * 2.2) {
        for (let i = 0; i < obj.colliders.length; i++) list.push(obj.colliders[i]);
      }
    }
    return list;
  }

  function resolveCircleAABB(pos, radius, height, cols) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (c.active === false) continue;
        if (pos.y + height <= c.minY + 0.05 || pos.y + 0.38 >= c.maxY) continue;
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          const d = Math.sqrt(d2);
          if (d > 0.0001) {
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          } else {
            const ox1 = Math.abs(pos.x - c.minX), ox2 = Math.abs(c.maxX - pos.x);
            const oz1 = Math.abs(pos.z - c.minZ), oz2 = Math.abs(c.maxZ - pos.z);
            const m = Math.min(ox1, ox2, oz1, oz2);
            if (m === ox1) pos.x = c.minX - radius;
            else if (m === ox2) pos.x = c.maxX + radius;
            else if (m === oz1) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
          }
        }
      }
    }
  }

  function sampleFloorY(x, z, curY) {
    const candidates = [];
    const maxStep = curY + 0.85;

    if (z >= HALF_D - 0.1) {
      let extY = STREET_Y;
      if (z <= 16.0 && Math.abs(x) <= HALF_W) {
        extY = 0.0;
      } else if (z > 16.0 && z <= 18.8 && Math.abs(x) <= 8.6) {
        const t = (18.8 - z) / 2.8;
        extY = STREET_Y + t * (0 - STREET_Y);
      } else if (z <= 34.0 && Math.abs(x) <= 34.0) {
        extY = STREET_Y + 0.18;
      }
      if (extY <= maxStep) candidates.push({ y: extY, surface: 'concrete', floor: 0 });
    }

    const inBuildingXZ = Math.abs(x) <= HALF_W + 0.2 && z >= -HALF_D - 0.2 && z <= HALF_D + 0.1;
    const inStairHole = Math.abs(x) < STAIR_HALF_W + 0.05 && z > STAIR_Z_BACK - 0.1 && z < STAIR_Z_ENTRY;

    if (inBuildingXZ) {
      if (inStairHole) {
        const approxF = Math.max(1, Math.min(MAX_FLOOR - 1, Math.floor((curY + 0.5) / FLOOR_H) + 1));
        for (let f = Math.max(1, approxF - 1); f <= Math.min(MAX_FLOOR - 1, approxF + 1); f++) {
          const bY = floorBaseY(f);
          if (z <= STAIR_Z_MID) {
            const sy = bY + FLOOR_H * 0.5;
            if (sy <= maxStep) candidates.push({ y: sy, surface: 'stairs', floor: f });
          } else if (x <= 0) {
            const t = Math.max(0, Math.min(1, (STAIR_Z_ENTRY - z) / FLIGHT_LEN));
            const sy = bY + t * (FLOOR_H * 0.5);
            if (sy <= maxStep) candidates.push({ y: sy, surface: 'stairs', floor: f });
          } else {
            const t = Math.max(0, Math.min(1, (z - STAIR_Z_MID) / FLIGHT_LEN));
            const sy = bY + FLOOR_H * 0.5 + t * (FLOOR_H * 0.5);
            if (sy <= maxStep) candidates.push({ y: sy, surface: 'stairs', floor: f });
          }
        }
      } else {
        const approxF = Math.max(1, Math.min(MAX_FLOOR, Math.floor((curY + 0.8) / FLOOR_H) + 1));
        for (let f = Math.max(1, approxF - 1); f <= Math.min(MAX_FLOOR, approxF + 1); f++) {
          const sy = floorBaseY(f);
          if (sy <= maxStep) {
            const surf = f === MAX_FLOOR ? 'roof' : (f === 1 ? 'concrete' : 'tile');
            candidates.push({ y: sy, surface: surf, floor: f });
          }
        }
      }
    }

    if (candidates.length === 0) return { y: STREET_Y, surface: 'concrete', floor: 0 };
    let best = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if (candidates[i].y > best.y) best = candidates[i];
    }
    return best;
  }

  function detectFloor(y, z) {
    if (z > HALF_D + 0.15) return 0;
    return Math.max(1, Math.min(MAX_FLOOR, Math.floor((y + 0.9) / FLOOR_H) + 1));
  }

  function rayAABB(ox, oy, oz, dx, dy, dz, maxT, c) {
    if (c.active === false) return maxT + 1;
    let tmin = 0, tmax = maxT;
    const invX = dx !== 0 ? 1 / dx : 1e9;
    let tx1 = (c.minX - ox) * invX, tx2 = (c.maxX - ox) * invX;
    if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
    tmin = Math.max(tmin, tx1); tmax = Math.min(tmax, tx2);
    if (tmax < tmin) return maxT + 1;

    const invY = dy !== 0 ? 1 / dy : 1e9;
    let ty1 = (c.minY - oy) * invY, ty2 = (c.maxY - oy) * invY;
    if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
    tmin = Math.max(tmin, ty1); tmax = Math.min(tmax, ty2);
    if (tmax < tmin) return maxT + 1;

    const invZ = dz !== 0 ? 1 / dz : 1e9;
    let tz1 = (c.minZ - oz) * invZ, tz2 = (c.maxZ - oz) * invZ;
    if (tz1 > tz2) { const tmp = tz1; tz1 = tz2; tz2 = tmp; }
    tmin = Math.max(tmin, tz1); tmax = Math.min(tmax, tz2);
    if (tmax < tmin) return maxT + 1;

    return tmin >= 0 ? tmin : maxT + 1;
  }

  function raycastWalls(ox, oy, oz, dx, dy, dz, maxDist, ignoreLowCover = false) {
    const cols = getAllColliders(oy);
    let bestT = maxDist;
    let hit = null;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (ignoreLowCover && c.tag === 'cover') continue;
      const t = rayAABB(ox, oy, oz, dx, dy, dz, bestT, c);
      if (t < bestT) { bestT = t; hit = c; }
    }
    return { dist: bestT, hit };
  }

  function hasLineOfSight(ax, ay, az, bx, by, bz, checkSmoke = true) {
    const vx = bx - ax, vy = by - ay, vz = bz - az;
    const dist = Math.hypot(vx, vy, vz);
    if (dist < 0.05) return true;
    const dx = vx / dist, dy = vy / dist, dz = vz / dist;
    const res = raycastWalls(ax, ay, az, dx, dy, dz, dist - 0.15, false);
    if (res.hit) return false;
    if (checkSmoke && smokeClouds.length > 0) {
      for (let i = 0; i < smokeClouds.length; i++) {
        const s = smokeClouds[i];
        if (s.life <= 0) continue;
        const sx = s.x - ax, sy = s.y - ay, sz = s.z - az;
        const proj = Math.max(0, Math.min(dist, sx * dx + sy * dy + sz * dz));
        const px = ax + dx * proj - s.x;
        const py = ay + dy * proj - s.y;
        const pz = az + dz * proj - s.z;
        if (px * px + py * py + pz * pz < s.r * s.r) return false;
      }
    }
    return true;
  }

  function openMainEntrance() {
    if (mainDoors.open) return false;
    mainDoors.open = true;
    mainDoors.collider.active = false;
    window.BreachAudio.playDoor(true);
    window.BreachAudio.playBreachHorn();
    return true;
  }

  function resetMainEntrance() {
    mainDoors.open = false;
    mainDoors.progress = 0;
    mainDoors.collider.active = true;
    if (mainDoors.left) mainDoors.left.position.x = -1.58;
    if (mainDoors.right) mainDoors.right.position.x = 1.58;
  }

  function addSmokeCloud(x, y, z) {
    const g = new THREE.Group();
    const sMat = new THREE.MeshBasicMaterial({ color: 0xb2bcc6, transparent: true, opacity: 0.72, depthWrite: false });
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.9 + Math.random() * 1.2, 8, 8), sMat);
      puff.position.set((Math.random() - 0.5) * 3.2, 0.7 + Math.random() * 1.7, (Math.random() - 0.5) * 3.2);
      g.add(puff);
    }
    g.position.set(x, y, z);
    scene.add(g);
    smokeClouds.push({ x, y: y + 1.4, z, r: 3.4, life: 12.0, maxLife: 12.0, mesh: g, mat: sMat });
  }

  function isPlayerInSmoke(x, y, z) {
    for (let i = 0; i < smokeClouds.length; i++) {
      const s = smokeClouds[i];
      if ((x - s.x) ** 2 + (y - s.y) ** 2 + (z - s.z) ** 2 < (s.r * 0.85) ** 2) return true;
    }
    return false;
  }

  function clearSmoke() {
    smokeClouds.forEach((s) => scene.remove(s.mesh));
    smokeClouds = [];
  }

  function update(dt, elapsed, camY = 0) {
    if (skyDome) {
      skyDome.position.y = camY * 0.92;
      skyDome.rotation.y = elapsed * 0.0045;
    }
    if (dustPoints) {
      const f = detectFloor(camY - 1.5, 0);
      const bY = floorBaseY(Math.max(1, f));
      dustPoints.position.y = bY + Math.sin(elapsed * 0.45) * 0.16;
      dustPoints.rotation.y = elapsed * 0.018;
      dustPoints.visible = camY > 0.5 && camY < ROOF_Y - 0.5;
    }

    // Gentle exterior twilight rain
    if (rainPoints) {
      rainPoints.visible = allowRain && (camY < 26 || camY >= ROOF_Y - 2);
      if (rainPoints.visible) {
        const arr = rainPoints.geometry.attributes.position.array;
        const fall = dt * 24;
        const baseY = camY >= ROOF_Y - 2 ? ROOF_Y - 2 : STREET_Y;
        for (let i = 0; i < arr.length; i += 6) {
          arr[i + 1] -= fall;
          arr[i + 4] -= fall;
          if (arr[i + 1] < baseY) {
            const top = baseY + 26 + Math.random() * 10;
            arr[i + 1] = top;
            arr[i + 4] = top - 0.72;
          }
        }
        rainPoints.geometry.attributes.position.needsUpdate = true;
      }
    }

    // Both armored SUV emergency strobes alternating with colored ground light
    for (let i = 0; i < suvStrobes.length; i++) {
      const st = suvStrobes[i];
      const blink = Math.sin(elapsed * 14 + st.phase) > 0;
      st.lBar.visible = blink;
      st.rBar.visible = !blink;
      st.strobePt.color.setHex(blink ? 0x38bdf8 : 0xff3b30);
    }

    // Ambient distant avenue traffic
    for (let i = 0; i < trafficCars.length; i++) {
      const c = trafficCars[i];
      c.group.position.x += c.dir * c.speed * dt;
      if (c.dir > 0 && c.group.position.x > 95) c.group.position.x = -95;
      else if (c.dir < 0 && c.group.position.x < -95) c.group.position.x = 95;
    }

    // Circling rooftop extraction helicopter with spinning rotors & sweeping searchlight
    if (heliGroup) {
      const orbitAng = elapsed * 0.24;
      heliGroup.position.set(Math.cos(orbitAng) * 26, ROOF_Y + 22 + Math.sin(elapsed * 0.9) * 1.4, Math.sin(orbitAng) * 24 + 4);
      heliGroup.rotation.y = -orbitAng + Math.PI;
      heliGroup.rotation.z = 0.08 + Math.sin(elapsed * 0.9) * 0.03;
      heliMainRotor.rotation.y += dt * 28;
      heliTailRotor.rotation.x += dt * 42;
      if (heliBeam) heliBeam.rotation.z = Math.sin(elapsed * 0.7) * 0.28;
      if (heliSpotPool) {
        heliSpotPool.position.x = Math.sin(elapsed * 0.65) * 3.8;
        heliSpotPool.position.z = 5.2 + Math.cos(elapsed * 0.5) * 2.8;
        heliSpotPool.material.opacity = 0.16 + Math.sin(elapsed * 2.6) * 0.05;
      }
    }

    // Dynamic architectural point lights following active floor height
    if (floorRigLights.length > 0) {
      const actF = detectFloor(camY - 1.5, 0);
      const bY = floorBaseY(Math.max(1, actF));
      const inBld = allowDynLights && camY > 0.2 && actF < MAX_FLOOR;
      const th = getFloorTheme(actF);
      for (let i = 0; i < floorRigLights.length; i++) {
        const fl = floorRigLights[i];
        fl.light.visible = inBld;
        if (inBld) {
          fl.light.position.set(fl.baseX, bY + 2.75, fl.baseZ);
          if (i === 1) fl.light.color.setHex(th.innerCol);
          fl.light.intensity = fl.baseInt * (i === 2 ? (0.85 + Math.sin(elapsed * 2.1) * 0.12) : 1.0);
        }
      }
    }

    // Spinning HVAC fans & rotating radar dish on ROOF
    for (let i = 0; i < roofSpinners.length; i++) {
      roofSpinners[i].obj.rotation.y += dt * roofSpinners[i].speed;
    }

    if (mainDoors.open && mainDoors.progress < 1) {
      mainDoors.progress = Math.min(1, mainDoors.progress + dt * 1.6);
      const slide = mainDoors.progress * 3.0;
      mainDoors.left.position.x = -1.58 - slide;
      mainDoors.right.position.x = 1.58 + slide;
    }
    for (const fl of loadedFloors.values()) {
      for (let i = 0; i < fl.doors.length; i++) {
        const d = fl.doors[i];
        const target = d.open ? 1 : 0;
        if (Math.abs(d.progress - target) > 0.005) {
          d.progress += (target - d.progress) * Math.min(1, dt * 6.5);
          d.pivot.rotation.y = d.progress * d.openAngle;
        }
      }
      if (fl.supply && !fl.supply.used) {
        fl.supply.mesh.children[1].material.color.setHSL(0.13, 0.85, 0.55 + Math.sin(elapsed * 4) * 0.16);
        if (fl.supply.mesh.children[2]) {
          const rs = 1 + Math.sin(elapsed * 3.5) * 0.12;
          fl.supply.mesh.children[2].scale.set(rs, rs, 1);
        }
      }
    }

    const beaconOn = Math.sin(elapsed * 4.6) > -0.15;
    for (let i = 0; i < rooftopBeacons.length; i++) rooftopBeacons[i].visible = beaconOn;
    const cityOn = Math.sin(elapsed * 2.2) > 0.2;
    for (let i = 0; i < cityBeacons.length; i++) cityBeacons[i].visible = (i % 2 === 0 ? cityOn : !cityOn);

    if (extractionRing) {
      const s = 1 + Math.sin(elapsed * 3) * 0.05;
      extractionRing.scale.set(s, s, 1);
      extractionRing.material.opacity = 0.56 + Math.sin(elapsed * 3.2) * 0.34;
    }
    if (extractionLight) {
      extractionLight.intensity = 1.4 + Math.sin(elapsed * 4.5) * 0.65;
    }
    for (let i = smokeClouds.length - 1; i >= 0; i--) {
      const s = smokeClouds[i];
      s.life -= dt;
      s.mesh.rotation.y += dt * 0.08;
      if (s.life <= 0) {
        scene.remove(s.mesh);
        smokeClouds.splice(i, 1);
      } else if (s.life < 2.5) {
        s.mat.opacity = 0.72 * (s.life / 2.5);
      }
    }
  }

  function findNearbyInteractable(px, py, pz) {
    if (!mainDoors.open && Math.abs(px) < 5.6 && pz > 14.0 && pz < 21.5 && py < 2.5) {
      return { type: 'entrance', label: 'BREACH MAIN ENTRANCE' };
    }
    const f = detectFloor(py, pz);
    const fl = loadedFloors.get(f);
    if (!fl) return null;

    if (f === MAX_FLOOR && Math.hypot(px - 0, pz - 5.2) < 4.8) {
      return { type: 'extract', label: 'EXTRACT HELIPAD' };
    }
    if (fl.supply && !fl.supply.used) {
      if (Math.hypot(px - fl.supply.x, pz - fl.supply.z) < 2.6) {
        return { type: 'supply', label: 'RESUPPLY AMMO + MED', obj: fl.supply };
      }
    }
    for (let i = 0; i < fl.doors.length; i++) {
      const d = fl.doors[i];
      if (Math.hypot(px - d.cx, pz - d.cz) < 2.7) {
        return { type: 'door', label: d.open ? 'CLOSE DOOR' : 'OPEN DOOR', obj: d };
      }
    }
    return null;
  }

  function toggleDoor(d) {
    d.open = !d.open;
    d.col.active = !d.open;
    window.BreachAudio.playDoor(d.open);
  }

  function setEffectsEnabled(rainOn, dynLightsOn) {
    allowRain = rainOn !== false;
    allowDynLights = dynLightsOn !== false;
    if (rainPoints && !allowRain) rainPoints.visible = false;
    if (floorRigLights.length > 0 && !allowDynLights) {
      floorRigLights.forEach((f) => { f.light.visible = false; });
    }
  }

  return {
    FLOOR_H, MAX_FLOOR, HALF_W, HALF_D, ROOF_Y, STREET_Y,
    STAIR_Z_ENTRY, STAIR_Z_MID, STAIR_Z_BACK,
    floorBaseY, getFloorName, getFloorTheme, init, streamFloorsAround, getLoadedFloor,
    getFloorMapData, getAllColliders, resolveCircleAABB, sampleFloorY, detectFloor,
    raycastWalls, hasLineOfSight, openMainEntrance, resetMainEntrance,
    isMainDoorOpen: () => mainDoors.open,
    addSmokeCloud, isPlayerInSmoke, clearSmoke,
    update, findNearbyInteractable, toggleDoor, setEffectsEnabled
  };
})();
