import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStore, useOfflineStore } from '@/store/offlineStore';
import type { Card, Player } from '@/types/game';

const get = useOfflineStore.getState;
const card = (id: string, rank: Card['rank']): Card => ({ id, rank, suit: 'hearts', faceUp: false });
const player = (id: string, cards: Card[]): Player => ({ id, name: id, cards, avatarColor: '', isHost: id === 'human', isReady: true, score: 0, totalScore: 0 });

function setup(currentPlayerIndex = 0) {
  useOfflineStore.setState({
    players: [player('human', [card('give', '2'), card('keep', '3')]), player('bot', [card('match', '5'), card('bot-keep', '7')])],
    gamePhase: 'playing', turnPhase: 'draw', currentPlayerIndex,
    discardPile: [{ ...card('discard', '5'), faceUp: true }],
    drawPile: [card('draw', '6')], botMemories: {}, autoPlayBots: false,
  });
}

describe('offline TAP window lifecycle', () => {
  beforeEach(() => { vi.useFakeTimers(); resetStore(); });
  afterEach(() => { vi.clearAllTimers(); resetStore(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it.each([0, 1])('keeps human swap privilege past the initial deadline on turn %i', (turn) => {
    setup(turn);
    get().openTapWindow(turn);
    const id = get().tapState?.windowId;
    get().activateTap();
    vi.advanceTimersByTime(3500);
    expect(get().tapState?.phase).toBe('selecting');
    get().tapSelectCard('match');
    get().confirmTapDiscard();
    expect(get().tapState).toMatchObject({ phase: 'swapping', windowId: id, tapperIndex: 0 });
    vi.advanceTimersByTime(4000);
    expect(get().tapState?.phase).toBe('swapping');
    get().tapSwapCard('give');
    expect(get().players[0].cards.map(c => c.id)).toEqual(['keep']);
    expect(get().players[1].cards.map(c => c.id)).toEqual(['bot-keep', 'give']);
    expect(get().discardPile.at(-1)?.id).toBe('match');
    expect(get().tapState).toBeNull();
  });

  it('preserves a confirmed human swap when the original timer expires', () => {
    setup();
    get().openTapWindow(0);
    get().activateTap();
    get().tapSelectCard('match');
    get().confirmTapDiscard();
    vi.advanceTimersByTime(3500);
    expect(get().tapState?.phase).toBe('swapping');
    get().tapSwapCard('give');
    expect(get().tapState).toBeNull();
    expect(get().players[1].cards.map(c => c.id)).toContain('give');
  });

  it('auto-finalizes a bot tap even on the human turn', () => {
    setup();
    get().updateSettings({ botDifficulty: 'hard' });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    useOfflineStore.setState({ botMemories: { bot: { knownCards: { match: { value: 5, turnLearned: 0 } } } } });
    get().openTapWindow(0);
    const id = get().tapState?.windowId;
    vi.advanceTimersByTime(800);
    expect(get().tapState).toMatchObject({ phase: 'swapping', windowId: id, tapperIndex: 1 });
    vi.advanceTimersByTime(2200);
    expect(get().tapState).toBeNull();
    expect(get().turnPhase).toBe('end_turn');
  });

  it('does not let an expired callback close a newer window', () => {
    setup();
    get().openTapWindow(0);
    const old = get().tapState?.windowId;
    vi.advanceTimersByTime(1000);
    get().openTapWindow(0);
    const next = get().tapState?.windowId;
    expect(next).not.toBe(old);
    vi.advanceTimersByTime(2000);
    expect(get().tapState).toMatchObject({ phase: 'window', windowId: next });
    vi.advanceTimersByTime(1000);
    expect(get().tapState).toBeNull();
  });
});