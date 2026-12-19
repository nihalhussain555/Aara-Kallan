import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeRaja,
  advanceToRajaReveal,
  buildRoleDeck,
  createNewRound,
  markRoleRevealed,
  roleMetaFor,
  sanitizeCustomRoles,
  projectRoomForPlayer,
  submitDiscoveryPick,
  validateCustomRoleDraft,
} from '../src/game/gameEngine.js';
import {
  CUSTOM_ROLE_NAME_MAX,
  DEFAULT_ROLE_POINTS,
  DEFAULT_SETTINGS,
  MAX_CUSTOM_ROLES,
  ROLES,
} from '../src/game/constants.js';
import { RoomManager } from '../src/game/roomManager.js';

function makePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${i + 1}`,
    name: `Player ${i + 1}`,
    avatar: 'crown',
    isBot: false,
    ready: true,
    connected: true,
  }));
}

function openRoom() {
  const roomManager = new RoomManager();
  const created = roomManager.createRoom({
    playerName: 'Host',
    settings: DEFAULT_SETTINGS,
    mode: 'friends',
    socketId: 'sock-host',
  });
  assert.equal(created.ok, true);
  const joined = roomManager.joinRoom({
    roomCode: created.room.code,
    playerName: 'Guest',
    socketId: 'sock-guest',
  });
  assert.equal(joined.ok, true);
  return { roomManager, room: created.room, guest: joined.player };
}

test('sanitizeCustomRoles keeps names and points unique inside the room', () => {
  const roles = sanitizeCustomRoles([
    { name: 'Charana', points: 300 },
    { name: ' charana ', points: 400 }, // same name, different case
    { name: 'Patwari', points: 300 }, // same points as an accepted row
    { name: 'Raja', points: 900 }, // a royal role may not be shadowed
    { name: 'P', points: 100 }, // below the minimum name length
    { name: 'Karyasth', points: 999999 }, // above the maximum points
    { name: 'Adakkar', points: '700' }, // numeric string is fine
    { name: 'Bhecari'.padEnd(CUSTOM_ROLE_NAME_MAX + 6, 'x'), points: 800 }, // trimmed to the cap
  ]);

  assert.deepEqual(
    roles.map((r) => [r.name, r.points]),
    [
      ['Charana', 300],
      ['Adakkar', 700],
      ['Bhecari'.padEnd(CUSTOM_ROLE_NAME_MAX, 'x'), 800],
    ]
  );
  assert.ok(roles.every((r) => r.id.startsWith('cr-')));
  assert.equal(new Set(roles.map((r) => r.id)).size, roles.length);
});

test('sanitizeCustomRoles caps the roster and survives junk input', () => {
  assert.deepEqual(sanitizeCustomRoles(undefined), []);
  assert.deepEqual(sanitizeCustomRoles('Charana'), []);
  assert.deepEqual(sanitizeCustomRoles([{}, null, { name: 'ok', points: 'x' }]), []);

  const many = Array.from({ length: MAX_CUSTOM_ROLES + 3 }, (_, i) => ({
    name: `Role ${i + 1}`,
    points: (i + 1) * 10,
  }));
  assert.equal(sanitizeCustomRoles(many).length, MAX_CUSTOM_ROLES);
});

test('validateCustomRoleDraft names the clash the host has to fix', () => {
  const siblings = [{ id: 'cr-aaaa1111', name: 'Charana', points: 300 }];

  assert.match(validateCustomRoleDraft({ name: 'Charana', points: 500 }, siblings).error, /already exists/);
  assert.match(validateCustomRoleDraft({ name: 'Patwari', points: 300 }, siblings).error, /already scores 300/);
  assert.match(validateCustomRoleDraft({ name: 'Kallan', points: 100 }, siblings).error, /royal court role/);
  assert.match(validateCustomRoleDraft({ name: 'Patwari', points: 2.5 }, siblings).error, /whole number/);
  assert.match(validateCustomRoleDraft({ name: 'A', points: 200 }, siblings).error, /needs 2 to/);

  const fresh = validateCustomRoleDraft({ name: 'Patwari', points: 450 }, siblings);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.role.name, 'Patwari');
  assert.ok(fresh.role.id.startsWith('cr-'));
});

test('custom roles replace optional roster roles without creating duplicate cards', () => {
  const custom = sanitizeCustomRoles([
    { name: 'Charana', points: 300 },
    { name: 'Patwari', points: 400 },
  ]);

  const deck = buildRoleDeck(7, custom);
  assert.equal(deck.length, 7);
  for (const core of [ROLES.RAJA, ROLES.RANI, ROLES.POLICE, ROLES.KALLAN]) {
    assert.equal(deck.filter((r) => r === core).length, 1);
  }
  assert.equal(new Set(deck).size, 7);
  assert.equal(deck.filter((r) => r === custom[0].id).length, 1);
  assert.equal(deck.filter((r) => r === custom[1].id).length, 1);
  assert.equal(deck.includes('PRAJA'), false);

  // Four players means no spare seat, so the traditional four-rung court is dealt untouched.
  assert.deepEqual(
    [...buildRoleDeck(4, custom)].sort(),
    [ROLES.KALLAN, ROLES.POLICE, ROLES.RAJA, ROLES.RANI].sort()
  );

  // A wider court fills remaining slots from the unique configured roster.
  const deck10 = buildRoleDeck(10, custom);
  assert.equal(deck10.length, 10);
  assert.equal(new Set(deck10).size, 10);
  assert.equal(deck10.includes('PRAJA'), false);

  for (let count = 4; count <= 16; count += 1) {
    const roster = buildRoleDeck(count, []);
    assert.equal(roster.length, count);
    assert.equal(new Set(roster).size, count);
    assert.equal(roster.includes('PRAJA'), false);
  }
});

test('AI rooms fill the selected 4–16 seats and deal one unique role per player', () => {
  for (let count = 4; count <= 16; count += 1) {
    const manager = new RoomManager();
    const created = manager.createRoom({
      playerName: 'Solo Player',
      settings: DEFAULT_SETTINGS,
      mode: 'ai',
      aiConfig: { playerCount: count, difficulty: 'medium' },
    });
    assert.equal(created.ok, true);
    assert.equal(created.room.settings.playerCount, count);
    assert.equal(created.room.players.length, count);

    const round = createNewRound(created.room.players, 1, created.room.settings);
    assert.equal(round.cards.length, count);
    assert.equal(new Set(round.cards.map((card) => card.role)).size, count);
    assert.equal(new Set(round.cards.map((card) => card.holderId)).size, count);
    assert.equal(Object.values(round.rolesByPlayerId).filter((role) => role === ROLES.KALLAN).length, 1);
    assert.equal(Object.values(round.rolesByPlayerId).filter((role) => role === ROLES.RAJA).length, 1);
    assert.equal(Object.values(round.rolesByPlayerId).filter((role) => role === ROLES.RANI).length, 1);

    const projected = projectRoomForPlayer(
      { ...created.room, status: 'IN_GAME', roundState: round, roundHistory: [] },
      created.player.id
    );
    assert.equal(projected.players.find((player) => player.id !== created.player.id).role, null);
    manager.destroyRoom(created.room.code);
  }
});

test('custom role points settle into the round scores beside the royal roles', () => {
  const players = makePlayers(6);
  const custom = sanitizeCustomRoles([{ name: 'Charana', points: 320 }]);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS, custom);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, DEFAULT_SETTINGS);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', DEFAULT_SETTINGS, players);

  const holder = players.find((p) => rs.rolesByPlayerId[p.id] === custom[0].id);
  assert.ok(holder, 'the custom role was dealt to somebody');
  assert.notEqual(holder.id, rs.kallanId);
  assert.deepEqual(rs.discovery.sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    custom[0].id,
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);

  // Walk the ladder. A correct pick passes the turn to the seat that was found, so every rung
  // is banked by the rung above it — the host-authored Charana price pays out exactly like a
  // royal rung, just to a different seat.
  const crownSeat = rs.rajaId;
  let expectedFinder = crownSeat;
  while (rs.discovery.targetRole !== ROLES.KALLAN) {
    rs.discovery.lockedUntil = 0;
    const target = rs.cards.find((c) => c.role === rs.discovery.targetRole).holderId;
    const res = submitDiscoveryPick(rs, players, rs.discovery.chooserId, target, DEFAULT_SETTINGS);
    assert.equal(res.correct, true, JSON.stringify(res));
    assert.equal(res.award.playerId, expectedFinder, 'each rung pays the seat that hunted it');
    assert.equal(rs.discovery.chooserId, target, 'the discovered player carries the search downward');
    expectedFinder = target;
  }
  rs.discovery.lockedUntil = 0;
  const finalCall = submitDiscoveryPick(rs, players, rs.discovery.chooserId, rs.kallanId, DEFAULT_SETTINGS);
  assert.equal(finalCall.correct, true);
  assert.equal(rs.resolution.caught, true);

  const hunter = rs.roundScores[crownSeat];
  assert.deepEqual(
    hunter.discoveries.map((e) => e.amount),
    [1600],
    'the crown only ever hunted the Rani before the turn passed down'
  );
  assert.deepEqual(
    rs.scoreLedger.map((e) => e.amount).sort((a, b) => a - b),
    [320, 1300, 1500, 1600],
    'the three rung awards plus the final call, the Charana price included'
  );
  assert.equal(hunter.totalPoints, 1600);
  const charanaPay = rs.scoreLedger.find((e) => e.roleId === custom[0].id);
  assert.equal(charanaPay.amount, 320);
  assert.equal(charanaPay.roleName, 'Charana');
  assert.equal(roleMetaFor(charanaPay.roleId, custom).name, 'Charana');
  // The caller held the Police chit on the final call, so the badge banks its own configured
  // value and the thief is paid nothing at all.
  const finalPick = rs.discovery.history.at(-1);
  assert.equal(rs.rolesByPlayerId[finalPick.chooserId], ROLES.POLICE);
  assert.equal(rs.roundScores[finalPick.chooserId].totalPoints, DEFAULT_ROLE_POINTS[ROLES.POLICE]);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0, '§1: the Kallan never scores');
  assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
  // Each rung paid its own hunter: crown → Rani seat → Charana seat.
  const raniSeat = rs.cards.find((c) => c.role === ROLES.RANI).holderId;
  const charanaSeat = rs.cards.find((c) => c.role === custom[0].id).holderId;
  assert.equal(rs.roundScores[raniSeat].totalPoints, 1500, 'the Rani banked the Charana rung');
  assert.equal(rs.roundScores[charanaSeat].totalPoints, 320, 'the Charana banked the Police rung');
  // The sealed citizen never scores: it was only ever a decoy.
  const kallan = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.KALLAN);
  assert.equal(rs.roundScores[kallan.id].totalPoints, 0);
});

test('a room without custom roles scores from the configured rank table only', () => {
  const players = makePlayers(5);
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.rolePoints = { ...DEFAULT_ROLE_POINTS, [ROLES.POLICE]: 111 };
  const rs = createNewRound(players, 1, settings);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, settings);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', settings, players);
  assert.deepEqual(rs.customRoles, []);

  const crownSeat = rs.rajaId;
  let expectedFinder = crownSeat;
  while (rs.discovery.targetRole !== ROLES.KALLAN) {
    rs.discovery.lockedUntil = 0;
    const target = rs.cards.find((c) => c.role === rs.discovery.targetRole).holderId;
    const res = submitDiscoveryPick(rs, players, rs.discovery.chooserId, target, settings);
    assert.equal(res.award.playerId, expectedFinder);
    expectedFinder = target;
  }
  rs.discovery.lockedUntil = 0;
  const policeSeat = rs.discovery.chooserId;
  submitDiscoveryPick(rs, players, policeSeat, rs.kallanId, settings);
  assert.equal(rs.roundScores[crownSeat].totalPoints, 1600);
  assert.equal(
    rs.roundScores[policeSeat].totalPoints,
    111,
    '§2: the catch pays the configured Police value to the badge'
  );
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0, '§1: the thief scores nothing');
  assert.equal(
    rs.scoreLedger.reduce((sum, e) => sum + e.amount, 0),
    Object.values(rs.roundScores).reduce((sum, s) => sum + s.totalPoints, 0)
  );
});

test('only the host may write the room’s custom roles', () => {
  const { roomManager, room, guest } = openRoom();

  const denied = roomManager.saveCustomRole(room, guest.id, { name: 'Charana', points: 300 });
  assert.equal(denied.ok, false);
  assert.match(denied.error, /Only the host/);
  assert.equal(roomManager.removeCustomRole(room, guest.id, 'cr-whatever').ok, false);
  assert.deepEqual(room.customRoles, []);

  assert.equal(roomManager.saveCustomRole(room, room.hostId, { name: 'Charana', points: 300 }).ok, true);
});

test('custom roles lock for the match and reopen when it ends', () => {
  const { roomManager, room } = openRoom();
  assert.equal(room.status, 'LOBBY');
  const added = roomManager.saveCustomRole(room, room.hostId, { name: 'Charana', points: 300 });
  assert.equal(added.ok, true);

  room.status = 'IN_GAME';
  assert.match(roomManager.saveCustomRole(room, room.hostId, { name: 'Patwari', points: 400 }).error, /locked/);
  assert.match(roomManager.removeCustomRole(room, room.hostId, added.role.id).error, /locked/);
  assert.equal(room.customRoles.length, 1);

  // Requirement: the host may manage roles again once the match is over.
  room.status = 'GAME_OVER';
  assert.equal(roomManager.removeCustomRole(room, room.hostId, added.role.id).ok, true);
  assert.deepEqual(room.customRoles, []);
  assert.equal(roomManager.saveCustomRole(room, room.hostId, { name: 'Bhecari', points: 150 }).ok, true);
  assert.equal(roomManager.getRoom(room.code).customRoles.length, 1);
});

test('editing a role keeps its id and re-checks uniqueness against the others', () => {
  const { roomManager, room } = openRoom();
  const first = roomManager.saveCustomRole(room, room.hostId, { name: 'Charana', points: 300 });
  const second = roomManager.saveCustomRole(room, room.hostId, { name: 'Patwari', points: 400 });
  assert.equal(room.customRoles.length, 2);

  // Taking over another role's name is refused...
  assert.equal(
    roomManager.saveCustomRole(room, room.hostId, { id: second.role.id, name: 'Charana', points: 500 })
      .ok,
    false
  );
  // ...but a role may keep its own name while its points move.
  const renamed = roomManager.saveCustomRole(room, room.hostId, {
    id: second.role.id,
    name: 'Patwari',
    points: 450,
  });
  assert.equal(renamed.ok, true);
  assert.equal(renamed.customRoles.find((r) => r.id === second.role.id).points, 450);
  assert.equal(renamed.customRoles.length, 2);

  assert.equal(
    roomManager.saveCustomRole(room, room.hostId, { id: 'cr-gone', name: 'Ghost', points: 900 }).ok,
    false
  );
});

test('custom roles survive a play-again reset and stay per-room', () => {
  const { roomManager, room } = openRoom();
  roomManager.saveCustomRole(room, room.hostId, { name: 'Charana', points: 300 });

  const other = roomManager.createRoom({ playerName: 'Other', mode: 'friends' });
  assert.deepEqual(other.room.customRoles, []);
  assert.equal(roomManager.getRoom(room.code).customRoles.length, 1);

  roomManager.resetForPlayAgain(room);
  assert.equal(room.status, 'LOBBY');
  assert.equal(room.customRoles.length, 1);
  assert.equal(room.customRoles[0].name, 'Charana');
});
