/* Tactical Enemy AI (6 States, Laser Sights, Commander) & 3 Allied Squad Teammates */
window.BreachAI = (function () {
  let scene = null;
  let enemies = [];
  let teammates = [];
  let spawnedFloors = new Set();
  let clearedFloors = new Set();
  let combatTokens = 0;
  let onFloorClearedCb = null;

  const TEAM_NAMES = ['VANGUARD', 'SPECTRE', 'ROOK'];

  function makeOperatorMesh(isEnemy, isHeavy = false, isCommander = false) {
    const g = new THREE.Group();
    const scale = isCommander ? 1.18 : (isHeavy ? 1.12 : 1.0);
    const bodyColor = isEnemy ? (isHeavy || isCommander ? 0x1a1518 : 0x202328) : 0x223344;
    const vestColor = isEnemy ? 0x2c2426 : 0x1e2c3a;
    const accentColor = isEnemy ? (isCommander ? 0xd4af37 : (isHeavy ? 0xff453a : 0xd93838)) : 0x4ea8de;

    const bMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72, metalness: 0.16 });
    const vMat = new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.62, metalness: 0.36 });
    const aMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x38322c, roughness: 0.9 });

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.82, 0.24), bMat);
    legL.position.set(-0.14, 0.41, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.82, 0.24), bMat);
    legR.position.set(0.14, 0.41, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.3), vMat);
    torso.position.set(0, 1.12, 0);

    const shL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.26), aMat);
    shL.position.set(-0.29, 1.38, 0);
    const shR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.26), aMat);
    shR.position.set(0.29, 1.38, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.28), skinMat);
    head.position.set(0, 1.61, 0);
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.33), vMat);
    helmet.position.set(0, 1.71, -0.01);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.04), aMat);
    visor.position.set(0, 1.61, 0.15);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.62), new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.4, metalness: 0.8 }));
    gun.position.set(0.22, 1.16, 0.32);

    // Muzzle flash sprite on AI rifle
    const mFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: isEnemy ? 0xffa04a : 0x8fd3ff })
    );
    mFlash.position.set(0.22, 1.16, 0.68);
    mFlash.visible = false;

    // Subtle red laser-sight beam for aiming enemies (huge combat readability!)
    let laser = null;
    if (isEnemy) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0.22, 1.16, 0.64),
        new THREE.Vector3(0.22, 1.16, 7.5)
      ]);
      laser = new THREE.Line(lGeo, new THREE.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.28 }));
      laser.visible = false;
      g.add(laser);
    }

    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.07), new THREE.MeshBasicMaterial({ color: 0x0b0f14, side: THREE.DoubleSide }));
    hpBg.position.set(0, 2.04, 0);
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.045), new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide }));
    hpFill.position.set(0, 2.04, 0.005);
    hpBg.visible = isCommander;
    hpFill.visible = isCommander;

    g.add(legL, legR, torso, shL, shR, head, helmet, visor, gun, mFlash, hpBg, hpFill);
    g.scale.setScalar(scale);

    return { group: g, legL, legR, torso, hpBg, hpFill, gun, mFlash, laser };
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
        flashTimer: 0, walkPhase: 0, stuckTimer: 0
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

    fl.enemySpawns.forEach((sp) => {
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
        alive: true, deathAnim: 0, flashTimer: 0,
        state: 'PATROL', stateTimer: 0,
        reactTimer: 0.45 + Math.random() * 0.4,
        fireCd: 0.7 + Math.random() * 0.5,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        walkPhase: 0,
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
      // Fair tactical radar: detect enemies when alerted/in combat or within close sensor range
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
      const topY = e.pos.y + (e.isCommander ? 2.12 : (e.isHeavy ? 2.02 : 1.84));
      const rad = e.isHeavy ? 0.5 : 0.44;
      if (rDist <= rad && hy >= e.pos.y + 0.05 && hy <= topY) {
        bestT = proj;
        bestEnemy = e;
        isHead = hy >= e.pos.y + (e.isCommander ? 1.7 : (e.isHeavy ? 1.62 : 1.46));
      }
    }
    if (!bestEnemy) return null;
    return { enemy: bestEnemy, dist: bestT, point: origin.clone().addScaledVector(dir, bestT), headshot: isHead };
  }

  function damageEnemy(e, amount, srcPos) {
    if (!e || !e.alive) return false;
    e.hp -= amount;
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
    agent.yaw += diff * Math.min(1, dt * 8);
    return moved;
  }

  function animateOperator(agent, moved, dt) {
    if (moved > 0.005) {
      agent.walkPhase += dt * 9.5;
      const sw = Math.sin(agent.walkPhase) * 0.42;
      agent.mesh.legL.rotation.x = sw;
      agent.mesh.legR.rotation.x = -sw;
    } else {
      agent.mesh.legL.rotation.x *= 0.85;
      agent.mesh.legR.rotation.x *= 0.85;
    }
    if (agent.flashTimer > 0) {
      agent.flashTimer -= dt;
      agent.mesh.mFlash.visible = agent.flashTimer > 0;
    }
    agent.mesh.group.position.copy(agent.pos);
    agent.mesh.group.rotation.y = agent.yaw;
  }

  function update(dt, playerObj, cameraPos, onPlayerDamaged) {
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
          e.deathAnim = Math.max(0, e.deathAnim - dt * 2.2);
          e.mesh.group.rotation.x = -(1 - e.deathAnim) * (Math.PI / 2 - 0.1);
          e.mesh.group.position.y = e.pos.y + e.deathAnim * 0.12;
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
