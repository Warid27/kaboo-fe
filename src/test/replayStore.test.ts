import { describe, it, expect, beforeEach } from 'vitest';
import { useReplayStore, type StateSnapshot } from '@/store/replayStore';
import { captureSnapshot } from '@/store/snapshotHelper';
import type { Player } from '@/types/game';

function snapshot(turnNumber: number): StateSnapshot {
  return {
    players: [],
    drawPile: [],
    discardPile: [],
    heldCard: null,
    gamePhase: 'playing',
    turnPhase: 'draw',
    currentPlayerIndex: 0,
    effectType: null,
    kabooCalled: false,
    kabooCallerIndex: null,
    finalRoundTurnsLeft: 0,
    selectedCards: [],
    peekedCards: [],
    memorizedCards: [],
    tapState: null,
    turnNumber,
  };
}

describe('replayStore', () => {
  beforeEach(() => useReplayStore.getState().clearHistory());

  it('cannot undo with fewer than two snapshots', () => {
    expect(useReplayStore.getState().undo()).toBeNull();
    useReplayStore.getState().pushSnapshot('draw', snapshot(1));
    expect(useReplayStore.getState().canUndo).toBe(false);
    expect(useReplayStore.getState().undo()).toBeNull();
    expect(useReplayStore.getState().history).toHaveLength(1);
  });

  it('undo drops the latest snapshot and returns the previous one', () => {
    const { pushSnapshot } = useReplayStore.getState();
    pushSnapshot('draw', snapshot(1));
    pushSnapshot('swap', snapshot(2));
    pushSnapshot('endTurn', snapshot(3));
    expect(useReplayStore.getState().canUndo).toBe(true);

    expect(useReplayStore.getState().undo()?.turnNumber).toBe(2);
    expect(useReplayStore.getState().history.map((h) => h.action)).toEqual(['draw', 'swap']);
    expect(useReplayStore.getState().undo()?.turnNumber).toBe(1);
    expect(useReplayStore.getState().canUndo).toBe(false);
  });

  it('keeps at most 50 entries, dropping the oldest', () => {
    for (let i = 1; i <= 55; i++) useReplayStore.getState().pushSnapshot(`a${i}`, snapshot(i));
    const { history } = useReplayStore.getState();
    expect(history).toHaveLength(50);
    expect(history[0].snapshot.turnNumber).toBe(6);
    expect(history[49].snapshot.turnNumber).toBe(55);
  });

  it('clearHistory empties the history', () => {
    useReplayStore.getState().pushSnapshot('a', snapshot(1));
    useReplayStore.getState().pushSnapshot('b', snapshot(2));
    useReplayStore.getState().clearHistory();
    expect(useReplayStore.getState()).toMatchObject({ history: [], canUndo: false });
  });
});

describe('captureSnapshot', () => {
  const player: Player = {
    id: 'p0',
    name: 'You',
    avatarColor: '',
    cards: [{ id: 'c1', rank: '5', suit: 'clubs', faceUp: false }],
    isHost: true,
    isReady: true,
    score: 0,
    totalScore: 0,
  };

  it('copies arrays so later state changes do not leak into the snapshot', () => {
    const source = {
      ...snapshot(4),
      players: [player],
      drawPile: [{ id: 'd1', rank: '2' as const, suit: 'hearts' as const, faceUp: false }],
      heldCard: { id: 'h1', rank: 'K' as const, suit: 'spades' as const, faceUp: true },
      selectedCards: ['c1'],
    };
    const snap = captureSnapshot(source);

    source.players[0].cards.push({ id: 'c2', rank: '9', suit: 'clubs', faceUp: false });
    source.drawPile.pop();
    source.selectedCards.push('c9');
    source.heldCard.faceUp = false;

    expect(snap.players[0].cards).toHaveLength(1);
    expect(snap.drawPile).toHaveLength(1);
    expect(snap.selectedCards).toEqual(['c1']);
    expect(snap.heldCard?.faceUp).toBe(true);
    expect(snap.turnNumber).toBe(4);
  });

  it('fills missing optional card-id lists with empty arrays', () => {
    const rest: Partial<StateSnapshot> = { ...snapshot(1) };
    delete rest.selectedCards;
    delete rest.peekedCards;
    delete rest.memorizedCards;
    const snap = captureSnapshot(rest as Parameters<typeof captureSnapshot>[0]);
    expect(snap.selectedCards).toEqual([]);
    expect(snap.peekedCards).toEqual([]);
    expect(snap.memorizedCards).toEqual([]);
  });
});
