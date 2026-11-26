import { describe, test, expect, beforeEach, vi } from 'vitest';
import { useOfflineStore } from '../../store/offlineStore';
import { resetStore } from '../../store/offlineStore';

describe('Scenario 23: Effect During Kaboo Final Round', () => {
  beforeEach(() => {
    resetStore();
    vi.useFakeTimers();
  });

  test('should allow special effects to trigger during the final round after Kaboo is called', () => {
    const store = useOfflineStore.getState();
    
    // Setup: 3 players. P3 called Kaboo. It is now P1's turn in the final round.
    useOfflineStore.setState({
      players: [
        { id: 'p1', name: 'Player 1', avatarColor: '#FF0000', cards: [
          { id: 'p1-c1', rank: '5' as const, suit: 'hearts' as const, faceUp: false }
        ], score: 0, totalScore: 0, isHost: true, isReady: true },
        { id: 'p2', name: 'Player 2', avatarColor: '#00FF00', cards: [
          { id: 'p2-c1', rank: '2' as const, suit: 'hearts' as const, faceUp: false }
        ], score: 0, totalScore: 0, isHost: false, isReady: true },
        { id: 'p3', name: 'Player 3', avatarColor: '#0000FF', cards: [
          { id: 'p3-c1', rank: 'A' as const, suit: 'hearts' as const, faceUp: false }
        ], score: 0, totalScore: 0, isHost: false, isReady: true },
      ],
      drawPile: [{ id: 'c-J', rank: 'J' as const, suit: 'spades' as const, faceUp: false }],
      gamePhase: 'playing',
      currentPlayerIndex: 0,
      turnPhase: 'draw',
      kabooCalled: true,
      kabooCallerIndex: 2,
      finalRoundTurnsLeft: 2,
      settings: {
        numPlayers: 3,
        turnTimer: '30' as const,
        mattsPairsRule: true,
        useEffectCards: true,
        botDifficulty: 'medium' as const,
        targetScore: '100' as const,
      },
    });

    // 1. P1 draws a Jack (Blind Swap)
    store.drawCard();
    expect(useOfflineStore.getState().turnPhase).toBe('action');
    expect(useOfflineStore.getState().heldCard?.rank).toBe('J');

    // 2. P1 discards the Jack
    store.discardHeldCard();
    
    // 3. Verify effect triggers
    expect(useOfflineStore.getState().effectType).toBe('blind_swap');
    expect(useOfflineStore.getState().turnPhase).toBe('effect');

    // 4. Resolve effect: swap P1-c1 with P3-c1
    store.selectCard('p1-c1');
    store.selectCard('p3-c1');
    store.confirmEffect();

    // 5. Verify swap happened
    let state = useOfflineStore.getState();
    expect(state.players[0].cards[0].id).toBe('p3-c1');
    expect(state.players[2].cards[0].id).toBe('p1-c1');
    // confirmEffect now completes the tap lifecycle: tap_window -> end_turn
    expect(state.turnPhase).toBe('tap_window');
    vi.advanceTimersByTime(3000);
    state = useOfflineStore.getState();
    expect(state.turnPhase).toBe('end_turn');
  });
});
