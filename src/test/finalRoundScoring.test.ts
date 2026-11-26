import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import { createBotMemory } from '@/lib/botAI';
import type { Player } from '@/types/game';

function player(id: string, name: string, cardValues: number[]): Player {
  return {
    id,
    name,
    avatarColor: '',
    cards: cardValues.map((v, i) => ({
      id: `${id}-c${i}`,
      rank: String(v) as '2' | '3' | '4' | '5',
      suit: 'clubs' as const,
      faceUp: false,
    })),
    isHost: id === 'p0',
    isReady: true,
    score: 0,
    totalScore: 0,
  };
}

// Human (p0) calls KABOO. Final round: 2 bots (Luna, Rex) each get one turn.
// Last bot's endTurn must reach the scoring screen (audit regression).
describe('final round → scoring screen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
    useOfflineStore.setState({
      players: [player('p0', 'You', [2, 3]), player('p1', 'Luna', [4, 5]), player('p2', 'Rex', [1, 2])],
      botMemories: { p1: createBotMemory(), p2: createBotMemory() },
      gamePhase: 'kaboo_final',
      turnPhase: 'draw',
      currentPlayerIndex: 1, // Luna's final turn
      kabooCalled: true,
      kabooCallerIndex: 0,
      finalRoundTurnsLeft: 2,
      screen: 'game',
      autoPlayBots: true,
      drawPile: [
        { id: 'd1', rank: '2', suit: 'clubs', faceUp: false },
        { id: 'd2', rank: '3', suit: 'clubs', faceUp: false },
      ],
      discardPile: [],
      heldCard: null,
      tapState: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Luna's turn ends → Rex's turn starts (no premature scoring)", () => {
    const store = useOfflineStore.getState();
    store.simulateBotTurn(); // Luna draws
    vi.advanceTimersByTime(1200); // Luna decides (discard → no effect card)
    vi.advanceTimersByTime(3600); // tap window auto-finalizes → Luna endTurn → Rex scheduled

    const state = useOfflineStore.getState();
    expect(state.currentPlayerIndex).toBe(2);
    expect(state.gamePhase).toBe('kaboo_final');
    expect(state.finalRoundTurnsLeft).toBe(1);
    expect(state.screen).toBe('game');
  });

  it("Rex's final turn ends → cards revealed and screen === 'scoring'", () => {
    useOfflineStore.getState().simulateBotTurn(); // Luna draws
    // Luna: decide 1200 → tap auto-finalize 3000 → endTurn schedules Rex at
    // +1200; Rex draws immediately (turnPhase back to 'action').
    vi.advanceTimersByTime(1200 + 3000 + 1200);
    expect(useOfflineStore.getState().currentPlayerIndex).toBe(2);

    // Rex: decide 1200 → tap auto-finalize 3000 → endTurn → reveal.
    vi.advanceTimersByTime(1200 + 3000 + 1200);

    const final = useOfflineStore.getState();
    expect(final.gamePhase).toBe('reveal');
    expect(final.screen).toBe('scoring');
    expect(final.players.every((p) => p.cards.every((c) => c.faceUp))).toBe(true);
    expect(final.players.every((p) => p.totalScore > 0)).toBe(true);
  });

  it('revealAllCards directly sets screen to scoring', () => {
    useOfflineStore.getState().revealAllCards();
    const state = useOfflineStore.getState();
    expect(state.gamePhase).toBe('reveal');
    expect(state.screen).toBe('scoring');
  });
});
