const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require('@firebase/rules-unit-testing');

const PROJECT_ID = 'gen-lang-client-0593958343';
let testEnv;

function validSavePayload(overrides = {}) {
  return {
    floor: 7,
    x: 1.5,
    y: 21.0,
    z: -3.2,
    yaw: 1.57,
    hp: 84.5,
    inBuilding: true,
    missionActive: true,
    curWeaponIndex: 0,
    grenades: 2,
    smokes: 1,
    ammo: [
      { mag: 24, res: 120 },
      { mag: 40, res: 200 },
      { mag: 12, res: 60 }
    ],
    elapsedSec: 245.4,
    kills: 18,
    headshots: 7,
    shots: 92,
    hits: 44,
    createdAt: new Date(Date.now() - 60_000),
    updatedAt: new Date(Date.now() - 1_000),
    ...overrides
  };
}

function validSettingsPayload(overrides = {}) {
  return {
    quality: 'medium',
    controls: 'auto',
    mouseSens: 1.0,
    touchSens: 1.2,
    btnSize: 1.0,
    volume: 0.75,
    autoAim: false,
    haptics: true,
    createdAt: new Date(Date.now() - 60_000),
    updatedAt: new Date(Date.now() - 1_000),
    ...overrides
  };
}

function validRunPayload(overrides = {}) {
  return {
    floorReached: 50,
    kills: 112,
    headshots: 41,
    shots: 540,
    hits: 298,
    accuracy: 55,
    elapsedSec: 1842.3,
    squadAlive: 2,
    outcome: 'victory',
    createdAt: new Date(Date.now() - 5_000),
    ...overrides
  };
}

before(async () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8085
    }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

test('unauthenticated users cannot read or write any game data or runs', async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauth.doc('users/alice/gameData/save').get());
  await assertFails(unauth.doc('users/alice/gameData/save').set(validSavePayload()));
  await assertFails(unauth.doc('users/alice/gameData/settings').get());
  await assertFails(unauth.doc('users/alice/runs/run_1').set(validRunPayload()));
  await assertFails(unauth.doc('other/doc').set({ x: 1 }));
});

test('owner can create, read, update (preserving createdAt), and delete game save', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  const ref = alice.doc('users/alice/gameData/save');
  const initialCreatedAt = new Date(Date.now() - 120_000);
  await assertSucceeds(ref.set(validSavePayload({ createdAt: initialCreatedAt })));

  const snap = await assertSucceeds(ref.get());
  assert.equal(snap.exists, true);

  // Valid update keeping createdAt unchanged
  await assertSucceeds(
    ref.update({
      floor: 12,
      hp: 62.0,
      kills: 31,
      updatedAt: new Date(Date.now() - 500)
    })
  );

  // Cannot mutate createdAt on update
  await assertFails(
    ref.update({
      createdAt: new Date(Date.now() - 1_000),
      updatedAt: new Date(Date.now() - 500)
    })
  );

  // Cannot add ghost field
  await assertFails(
    ref.update({
      godMode: true,
      updatedAt: new Date(Date.now() - 500)
    })
  );

  // Cannot list gameData collection directly
  await assertFails(alice.collection('users/alice/gameData').get());

  // Owner can delete save
  await assertSucceeds(ref.delete());
});

test('game save rejects invalid schema, out-of-bounds values, bad ammo array, and future timestamps', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  const ref = alice.doc('users/alice/gameData/save');

  await assertFails(ref.set(validSavePayload({ floor: 51 })));
  await assertFails(ref.set(validSavePayload({ floor: 0 })));
  await assertFails(ref.set(validSavePayload({ hp: 150 })));
  await assertFails(ref.set(validSavePayload({ ammo: [{ mag: 10, res: 50 }] })));
  await assertFails(
    ref.set(
      validSavePayload({
        ammo: [
          { mag: 10, res: 50, extra: true },
          { mag: 10, res: 50 },
          { mag: 10, res: 50 }
        ]
      })
    )
  );
  await assertFails(ref.set(validSavePayload({ updatedAt: new Date(Date.now() + 600_000) })));
  await assertFails(ref.set(validSavePayload({ ghost: 'nope' })));
});

test('owner can create, read, update, and delete game settings while invalid enums fail', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  const ref = alice.doc('users/alice/gameData/settings');

  await assertSucceeds(ref.set(validSettingsPayload()));
  await assertSucceeds(ref.get());
  await assertSucceeds(
    ref.update({
      quality: 'high',
      autoAim: true,
      updatedAt: new Date(Date.now() - 500)
    })
  );
  await assertFails(ref.update({ quality: 'ultra', updatedAt: new Date(Date.now() - 500) }));
  await assertFails(ref.update({ volume: 2.0, updatedAt: new Date(Date.now() - 500) }));
  await assertFails(
    ref.update({ createdAt: new Date(Date.now() - 2_000), updatedAt: new Date(Date.now() - 500) })
  );
  await assertSucceeds(ref.delete());
});

test('owner can append, read, list, and delete runs, but cannot update runs', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  const ref = alice.doc('users/alice/runs/run_abc123');

  await assertSucceeds(ref.set(validRunPayload()));
  await assertSucceeds(ref.get());
  await assertSucceeds(alice.collection('users/alice/runs').get());
  await assertFails(ref.update({ kills: 999 }));
  await assertFails(alice.doc('users/alice/runs/run_bad').set(validRunPayload({ outcome: 'draw' })));
  await assertFails(alice.doc('users/alice/runs/run_bad2').set(validRunPayload({ squadAlive: 4 })));
  await assertSucceeds(ref.delete());
});

test('cross-user access is strictly denied across save, settings, and runs', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  const bob = testEnv.authenticatedContext('bob').firestore();

  await assertSucceeds(alice.doc('users/alice/gameData/save').set(validSavePayload()));
  await assertSucceeds(alice.doc('users/alice/gameData/settings').set(validSettingsPayload()));
  await assertSucceeds(alice.doc('users/alice/runs/run_1').set(validRunPayload()));

  await assertFails(bob.doc('users/alice/gameData/save').get());
  await assertFails(bob.doc('users/alice/gameData/save').set(validSavePayload()));
  await assertFails(bob.doc('users/alice/gameData/save').delete());
  await assertFails(bob.doc('users/alice/gameData/settings').get());
  await assertFails(bob.doc('users/alice/runs/run_1').get());
  await assertFails(bob.collection('users/alice/runs').get());
  await assertFails(bob.doc('users/alice/runs/run_1').delete());
});

test('root user document and unknown paths are denied even for authenticated users', async () => {
  const alice = testEnv.authenticatedContext('alice').firestore();
  await assertFails(alice.doc('users/alice').get());
  await assertFails(alice.doc('users/alice').set({ role: 'admin' }));
  await assertFails(alice.doc('users/alice/gameData/other').set(validSettingsPayload()));
  await assertFails(alice.doc('global/config').get());
});
