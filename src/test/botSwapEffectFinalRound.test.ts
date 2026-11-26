import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import { createBotMemory, botRememberCard } from '@/lib/botAI';
import type { Card, Player } from '@/types/game';

function card(id: string, rank: string, suit: string = 'clubs'): Card {
  return { id, rank: rank as Card['rank'], suit: suit as Card['suit'], faceUp: false };
}

function player(id: string, name: string, cards: Card[]): Player {
  return { id, name, avatarColor: '', cards, isHost: id === 'p0', isReady: true, score: 0, totalScore: 0 };
}

// UAT regression: human called KABOO; final-round bot Luna swapped 8H->3D and
// 8S->5H (swap path, not discard), and the effect/tap lifecycle stalled with
// the scoreboard absent. Bot swap path must resolve the effect via
// selectCard/confirmEffect, open the tap window, and advance the turn.
describe('bot swap-path effect in final round (UAT regression)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('bot swap into a blind-swap card resolves effect and completes tap lifecycle', () => {
    // Human hand: 8H-equivalent high cards will be swapped by the bot's effect.
    const human = player('p0', 'You', [card('h-8h', '8', 'hearts'), card('h-8s', '8', 'spades'), card('h-2c', '2')]);
    // Luna's worst known card is a black Jack (value 11) — swapping it out
    // discards it and triggers the blind_swap EFFECT on the swap path.
    const luna = player('p1', 'Luna', [card('l-j', 'J', 'spades'), card('l-4d', '4', 'diamonds'), card('l-5c', '5')]);

    let memory = createBotMemory();
    memory = botRememberCard(memory, 'l-j', card('l-j', 'J', 'spades'), 0);
    memory = botRememberCard(memory, 'l-4d', card('l-4d', '4'), 0);
    memory = botRememberCard(memory, 'l-5c', card('l-5c', '5'), 0);

    useOfflineStore.setState({
      players: [human, luna],
      botMemories: { p1: memory },
      gamePhase: 'kaboo_final',
      turnPhase: 'draw',
      currentPlayerIndex: 1,
      kabooCalled: true,
      kabooCallerIndex: 0,
      finalRoundTurnsLeft: 1,
      screen: 'game',
      autoPlayBots: true,
      // Bot draws a 2 (low card → swaps into worst known = her Jack → effect).
      drawPile: [card('d-2', '2'), card('d-x', '3')],
      discardPile: [card('first', '3')],
      heldCard: null,
      tapState: null,
      settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'medium', targetScore: '100' },
    });

    useOfflineStore.getState().simulateBotTurn();
    vi.advanceTimersByTime(1200); // draw → decide (swap Jack → l-9c) → effect

    let state = useOfflineStore.getState();
    expect(state.effectType).toBe('blind_swap');
    expect(state.turnPhase).toBe('effect');
    expect(state.discardPile[state.discardPile.length - 1].id).toBe('l-j');

    vi.advanceTimersByTime(1000); // resolveBotEffect: selectCard x2 + confirmEffect

    state = useOfflineStore.getState();
    expect(state.effectType).toBeNull();
    expect(state.turnPhase).toBe('tap_window');
    expect(state.tapState?.phase).toBe('window');
    // Effect swap actually happened: 2 cards exchanged hands, no duplicates.
    const allIds = state.players.flatMap((p) => p.cards.map((c) => c.id)).sort();
    expect(new Set(allIds).size).toBe(6);
    expect(allIds).toContain('d-2');

    vi.advanceTimersByTime(3000); // tap auto-finalize → Luna endTurn → final → reveal

    state = useOfflineStore.getState();
    expect(state.gamePhase).toBe('reveal');
    expect(state.screen).toBe('scoring');
    expect(state.players.every((p) => p.cards.every((c) => c.faceUp))).toBe(true);
  });

  it('bot discard-path effect still resolves (contrast with swap path)', () => {
    const human = player('p0', 'You', [card('h-1', '2'), card('h-2', '3')]);
    const luna = player('p1', 'Luna', [card('l-1', '4'), card('l-2', '6')]);

    useOfflineStore.setState({
      players: [human, luna],
      botMemories: { p1: botRememberCard(botRememberCard(createBotMemory(), 'l-1', card('l-1', '4'), 0), 'l-2', card('l-2', '6'), 0) },
      gamePhase: 'kaboo_final',
      turnPhase: 'draw',
      currentPlayerIndex: 1,
      kabooCalled: true,
      kabooCallerIndex: 0,
      finalRoundTurnsLeft: 1,
      screen: 'game',
      autoPlayBots: true,
      // Bot draws a 7 (peek_own effect, value 7 → discard path).
      drawPile: [card('d-7', '7'), card('d-x', '2')],
      discardPile: [card('first', '3')],
      heldCard: null,
      tapState: null,
      settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'medium', targetScore: '100' },
    });

    useOfflineStore.getState().simulateBotTurn();
    vi.advanceTimersByTime(1200); // draw → decide (discard) → effect peek_own

    let state = useOfflineStore.getState();
    expect(state.effectType).toBe('peek_own');

    vi.advanceTimersByTime(1000); // resolveBotEffect → resolveEffect (peek)
    vi.advanceTimersByTime(2500); // peek timeout → tap window
    vi.advanceTimersByTime(3000); // tap finalize → endTurn → reveal

    state = useOfflineStore.getState();
    expect(state.gamePhase).toBe('reveal');
    expect(state.screen).toBe('scoring');
  });
});
