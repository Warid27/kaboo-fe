import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import { Rank, Suit, Card } from '@/types/game';

function createMockCard(rank: Rank, suit: Suit, id: string): Card {
  return { id, rank, suit, faceUp: false };
}

const OWN_CARD = createMockCard('2', 'hearts', 'p1-c1');
const OWN_CARD_2 = createMockCard('3', 'hearts', 'p1-c2');
const BOT_CARD = createMockCard('5', 'spades', 'bot-c1');
const BOT_CARD_2 = createMockCard('6', 'spades', 'bot-c2');

function setupQueenEffect() {
  resetStore();
  vi.useFakeTimers();
  const store = useOfflineStore.getState();
  useOfflineStore.setState({
    gamePhase: 'playing',
    turnPhase: 'effect',
    effectType: 'semi_blind_swap',
    effectStep: 'select',
    players: [
      { id: 'p1', name: 'Player 1', cards: [OWN_CARD, OWN_CARD_2], score: 0, totalScore: 0, avatarColor: '', isHost: true, isReady: true },
      { id: 'bot', name: 'Bot', cards: [BOT_CARD, BOT_CARD_2], score: 0, totalScore: 0, avatarColor: '', isHost: false, isReady: true },
    ],
    currentPlayerIndex: 0,
    selectedCards: [],
    effectPreviewCardIds: [],
    showEffectOverlay: true,
  });
  return store;
}

describe('Scenario 15: Queen Effect Expanded (Peek ANY)', () => {
  beforeEach(() => {
    resetStore();
    vi.useFakeTimers();
  });

  it('should allow peeking at ANY card (own or opponent) with Queen effect', () => {
    const store = setupQueenEffect();

    // 1. Peek at OWN card -> lands in preview ids, not selectedCards
    store.selectCard('p1-c1');
    let state = useOfflineStore.getState();
    expect(state.effectPreviewCardIds).toContain('p1-c1');
    expect(state.effectStep).toBe('preview');
    expect(state.selectedCards).toEqual([]);

    // 2. Independent case: peek at OPPONENT card
    setupQueenEffect();
    store.selectCard('bot-c1');
    state = useOfflineStore.getState();
    expect(state.effectPreviewCardIds).toContain('bot-c1');
    expect(state.effectStep).toBe('preview');
    expect(state.selectedCards).toEqual([]);
  });

  it('should allow ANY distinct second target, including same-owner swaps', () => {
    const store = setupQueenEffect();

    // Own preview -> own target (same-owner swap)
    store.selectCard('p1-c1');
    store.selectCard('p1-c2');
    let state = useOfflineStore.getState();
    expect(state.selectedCards).toContain('p1-c2');
    store.confirmEffect();
    state = useOfflineStore.getState();
    expect(state.players[0].cards.map((c) => c.id)).toEqual(['p1-c2', 'p1-c1']);
    expect(state.effectType).toBeNull();

    // Opponent preview -> opponent target (independent setup)
    setupQueenEffect();
    store.selectCard('bot-c1');
    store.selectCard('bot-c2');
    state = useOfflineStore.getState();
    expect(state.selectedCards).toContain('bot-c2');
    store.confirmEffect();
    state = useOfflineStore.getState();
    expect(state.players[1].cards.map((c) => c.id)).toEqual(['bot-c2', 'bot-c1']);
    expect(state.effectType).toBeNull();
  });
});
