import { describe, it, expect } from 'vitest';
import { addLog, createMockPlayers, generateRoomCode } from '@/store/helpers';
import { AVATAR_COLORS, MOCK_PLAYER_NAMES, type Player, type TurnLogEntry } from '@/types/game';

describe('generateRoomCode', () => {
  it('returns 5 characters without look-alike characters (0, 1, I, O)', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{5}$/);
    }
  });
});

describe('createMockPlayers', () => {
  it('makes the first player the ready host with the given name', () => {
    const players = createMockPlayers(3, 'Kai');
    expect(players).toHaveLength(3);
    expect(players[0]).toMatchObject({ id: 'player-0', name: 'Kai', isHost: true, isReady: true, cards: [] });
    expect(players.slice(1).every((p) => !p.isHost && p.isReady)).toBe(true);
    expect(players[1].name).toBe(MOCK_PLAYER_NAMES[0]);
    expect(players[2].avatarColor).toBe(AVATAR_COLORS[2 % AVATAR_COLORS.length]);
  });

  it('falls back to "You" when no host name is given', () => {
    expect(createMockPlayers(1, '')[0].name).toBe('You');
  });

  it('gives every player a unique id', () => {
    const players = createMockPlayers(8, 'Host');
    expect(new Set(players.map((p) => p.id)).size).toBe(8);
  });
});

describe('addLog', () => {
  it('appends a log entry with the player name and color', () => {
    let state: { players: Player[]; turnLog: TurnLogEntry[] } = {
      players: createMockPlayers(2, 'Kai'),
      turnLog: [],
    };
    const get = () => state;
    const set = (partial: unknown) => {
      state = { ...state, ...(partial as object) };
    };
    addLog(get, set, 1, 'drew a card');
    addLog(get, set, 0, 'called KABOO');
    expect(state.turnLog).toHaveLength(2);
    expect(state.turnLog[0]).toMatchObject({ playerName: state.players[1].name, message: 'drew a card' });
    expect(state.turnLog[1]).toMatchObject({ playerName: 'Kai', playerColor: state.players[0].avatarColor });
    expect(state.turnLog[0].id).not.toBe(state.turnLog[1].id);
  });

  it('ignores an unknown player index', () => {
    const state = { players: createMockPlayers(1, 'Kai'), turnLog: [] as TurnLogEntry[] };
    let called = false;
    addLog(() => state, () => { called = true; }, 5, 'nothing');
    expect(called).toBe(false);
  });
});
