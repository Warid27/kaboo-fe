import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import { setupDrawPhase } from './testHelpers';

describe('Game Turns & Scoring', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('End Turn & Bot Turn', () => {
    function setupEndTurn() {
      setupDrawPhase(vi);

      let state = useOfflineStore.getState();
      state.drawCard();
      useOfflineStore.setState({
        heldCard: { id: 'test-2-clubs', suit: 'clubs', rank: '2', faceUp: true },
      });
      state = useOfflineStore.getState();
      state.discardHeldCard();

      vi.advanceTimersByTime(3500);
      return useOfflineStore.getState();
    }

    it('should advance to next player on end turn', () => {
      setupEndTurn();
      let state = useOfflineStore.getState();
      expect(state.turnPhase).toBe('end_turn');
      expect(state.currentPlayerIndex).toBe(0);

      state.endTurn();
      state = useOfflineStore.getState();
      expect(state.currentPlayerIndex).toBe(1);
      expect(state.turnPhase).toBe('draw');
    });

    it('should trigger bot turn in offline mode', () => {
      setupEndTurn();
      let state = useOfflineStore.getState();

      state.endTurn();
      state = useOfflineStore.getState();
      expect(state.currentPlayerIndex).toBe(1);

      vi.advanceTimersByTime(1500); // bot starts
      vi.advanceTimersByTime(1500); // bot decides
      vi.advanceTimersByTime(1500); // bot action
      vi.advanceTimersByTime(3500); // tap window
      vi.advanceTimersByTime(1500); // finalize

      state = useOfflineStore.getState();
      // Bot should have completed its turn
      expect(state.currentPlayerIndex).toBe(0);
      expect(state.turnPhase).toBe('draw');
    });
  });

  describe('KABOO Calling', () => {
    function setupKabooReady() {
      setupDrawPhase(vi);
      return useOfflineStore.getState();
    }

    it('should call KABOO and trigger final round', () => {
      setupKabooReady();
      let state = useOfflineStore.getState();
      expect(state.gamePhase).toBe('playing');

      state.callKaboo();
      state = useOfflineStore.getState();

      expect(state.kabooCalled).toBe(true);
      expect(state.kabooCallerIndex).toBe(0);
      expect(state.gamePhase).toBe('kaboo_final');
      expect(state.showKabooAnnouncement).toBe(true);
      expect(state.finalRoundTurnsLeft).toBe(1);

      vi.advanceTimersByTime(3500);
      state = useOfflineStore.getState();
      expect(state.showKabooAnnouncement).toBe(false);
    });
  });

  describe('Card Selection', () => {
    function setupActionSelection() {
      // Real valid action: human (index 0) in action phase with real hand cards.
      // selectCard toggles own-hand selection in action phase (Matt's pairs path).
      useOfflineStore.setState({
        gamePhase: 'playing',
        turnPhase: 'action',
        currentPlayerIndex: 0,
        players: [
          { id: 'p0', name: 'You', avatarColor: '', cards: [
            { id: 'card-1', rank: '2', suit: 'hearts', faceUp: false },
            { id: 'card-2', rank: '3', suit: 'hearts', faceUp: false },
          ], isHost: true, isReady: true, score: 0, totalScore: 0 },
          { id: 'p1', name: 'Bot', avatarColor: '', cards: [
            { id: 'card-3', rank: '4', suit: 'hearts', faceUp: false },
          ], isHost: false, isReady: true, score: 0, totalScore: 0 },
        ],
        selectedCards: [],
      });
    }

    it('should toggle card selection', () => {
      setupActionSelection();
      const store = useOfflineStore.getState();
      store.selectCard('card-1');
      let state = useOfflineStore.getState();
      expect(state.selectedCards).toContain('card-1');

      store.selectCard('card-1');
      state = useOfflineStore.getState();
      expect(state.selectedCards).not.toContain('card-1');
    });

    it('should clear selection', () => {
      setupActionSelection();
      const store = useOfflineStore.getState();
      store.selectCard('card-1');
      store.selectCard('card-2');
      store.clearSelection();

      const state = useOfflineStore.getState();
      expect(state.selectedCards).toHaveLength(0);
    });
  });
});
