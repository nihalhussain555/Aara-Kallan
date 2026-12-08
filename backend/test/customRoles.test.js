import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoleDeck,
  createNewRound,
  resolveRound,
  roleMetaFor,
  sanitizeCustomRoles,
  validateCustomRoleDraft,
} from '../src/game/gameEngine.js';
import {
  CUSTOM_ROLE_NAME_MAX,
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

test('buildRoleDeck seats each custom role once without dropping a royal role', () => {
  const custom = sanitizeCustomRoles([
    { name: 'Charana', points: 300 },
    { name: 'Patwari', points: 400 },
  ]);

  const deck = buildRoleDeck(7, custom);
  assert.equal(deck.length, 7);
  for (const core of [ROLES.RAJA, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN]) {
    assert.equal(deck.filter((r) => r === core).length, 1);
  }
  assert.equal(deck.filter((r) => r === custom[0].id).length, 1);
  assert.equal(deck.filter((r) => r === custom[1].id).length, 1);
  assert.equal(deck.filter((r) => r === ROLES.PRAJA).length, 1);

  // Four players means no spare seat, so the traditional court is dealt untouched.
  assert.deepEqual(
    [...buildRoleDeck(4, custom)].sort(),
    [ROLES.KALLAN, ROLES.MANTRI, ROLES.POLICE, ROLES.RAJA].sort()
  );

  // The regression guard: a room without custom roles decks out exactly as before.
  for (const count of [4, 6, 8, 10]) {
    assert.equal(buildRoleDeck(count, []).filter((r) => r === ROLES.PRAJA).length, count - 4);
  }
});

test('custom role points settle into the round scores beside the royal roles', () => {
  const players = makePlayers(6);
  const custom = sanitizeCustomRoles([{ name: 'Charana', points: 320 }]);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS, custom);

  const holder = players.find((p) => rs.rolesByPlayerId[p.id] === custom[0].id);
  assert.ok(holder, 'the custom role was dealt to somebody');
  assert.notEqual(holder.id, rs.kallanId);
  assert.equal(rs.rolesByPlayerId[rs.kallanId], ROLES.KALLAN);

  resolveRound(rs, players, DEFAULT_SETTINGS, { caught: false, by: 'TIMEOUT' });

  const entry = rs.roundScores[holder.id];
  assert.equal(entry.role, custom[0].id);
  assert.equal(entry.roleName, 'Charana');
  assert.equal(entry.totalPoints, 320);
  assert.equal(roleMetaFor(entry.role, custom).name, 'Charana');

  // Core roles are scored by the existing rules, not by the custom list.
  assert.equal(rs.roundScores[rs.rajaId].totalPoints, DEFAULT_SETTINGS.scoring.raja);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, DEFAULT_SETTINGS.scoring.kallanEscape);
  const praja = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA);
  assert.equal(rs.roundScores[praja.id].totalPoints, DEFAULT_SETTINGS.scoring.prajaMiss);
});

test('a room without custom roles scores exactly as the traditional court', () => {
  const players = makePlayers(5);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
  assert.deepEqual(rs.customRoles, []);
  resolveRound(rs, players, DEFAULT_SETTINGS, { caught: true, by: 'MANTRI' });
  assert.equal(rs.roundScores[rs.rajaId].totalPoints, DEFAULT_SETTINGS.scoring.raja);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, DEFAULT_SETTINGS.scoring.kallanCaught);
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
