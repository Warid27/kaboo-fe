import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { resetStore, useOfflineStore } from '@/store/offlineStore';
import { OfflineScoringScreen } from '@/components/scoring/OfflineScoringScreen';
import { createMockPlayers } from '@/store/helpers';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/components/scoring/ScoringView', () => ({
  ScoringView: ({ matchOver, onPlayAgain, onBackToLobby }: {
    matchOver: boolean; onPlayAgain: () => void; onBackToLobby: () => void;
  }) => (
    <div>
      <h1>{matchOver ? 'Match Over!' : 'Round Complete'}</h1>
      <button onClick={onPlayAgain}>{matchOver ? 'New Match' : 'Next Round'}</button>
      <button onClick={onBackToLobby}>Home</button>
    </div>
  ),
}));

describe('Offline match continuation and classic settings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
    push.mockClear();
  });
  afterEach(() => {
    vi.clearAllTimers();
    resetStore();
    vi.useRealTimers();
  });

  function setupScores(totals: number[]) {
    const players = createMockPlayers(2, 'QA Player').map((p, i) => ({
      ...p, totalScore: totals[i], score: totals[i],
    }));
    useOfflineStore.setState({
      players,
      settings: { ...useOfflineStore.getState().settings, numPlayers: 2, targetScore: '50' },
      screen: 'scoring', gamePhase: 'reveal', roundNumber: 1,
      autoPlayBots: true,
    });
  }

  it('shows Next Round below target and resumes board with cumulative score', () => {
    setupScores([19, 21]);
    render(<OfflineScoringScreen />);
    expect(screen.getByText('Round Complete')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next Round' }));
    const state = useOfflineStore.getState();
    expect(state.screen).toBe('game');
    expect(state.gamePhase).toBe('initial_look');
    expect(state.roundNumber).toBe(2);
    expect(state.players.map(p => p.totalScore)).toEqual([19, 21]);
    expect(state.players.every(p => p.cards.length === 4)).toBe(true);
    expect(Object.keys(state.botMemories)).toHaveLength(1);
    expect(state.settings.targetScore).toBe('50');
  });

  it('ends match at the selected target', () => {
    setupScores([49, 50]);
    render(<OfflineScoringScreen />);
    expect(screen.getByText('Match Over!')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New Match' }));
    expect(useOfflineStore.getState().screen).toBe('home');
    expect(useOfflineStore.getState().players).toHaveLength(0);
  });

  it('returns to actual home from scoreboard', () => {
    setupScores([19, 21]);
    render(<OfflineScoringScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(push).toHaveBeenCalledWith('/');
  });

  it.each([true, false])('effect toggle %s is applied when discarding a seven', enabled => {
    const store = useOfflineStore.getState();
    store.updateSettings({ useEffectCards: enabled, numPlayers: 2 });
    store.startOfflineGame();
    useOfflineStore.setState({
      gamePhase: 'playing', turnPhase: 'action',
      heldCard: { id: 'qa-seven', rank: '7', suit: 'hearts', faceUp: true },
    });
    useOfflineStore.getState().discardHeldCard();
    const state = useOfflineStore.getState();
    expect(state.effectType).toBe(enabled ? 'peek_own' : null);
    expect(state.turnPhase).toBe(enabled ? 'effect' : 'tap_window');
    expect(state.heldCard).toBeNull();
  });

  it('disabled effect toggle is respected when swapping out a seven', () => {
    const store = useOfflineStore.getState();
    store.updateSettings({ useEffectCards: false, numPlayers: 2 });
    store.startOfflineGame();
    const players = useOfflineStore.getState().players.map((p, i) => i === 0 ? {
      ...p, cards: [{ id: 'qa-own-seven', rank: '7' as const, suit: 'hearts' as const, faceUp: false }],
    } : p);
    useOfflineStore.setState({
      gamePhase: 'playing', turnPhase: 'action', players,
      heldCard: { id: 'qa-two', rank: '2', suit: 'clubs', faceUp: true },
    });
    useOfflineStore.getState().swapCard('qa-own-seven');
    const state = useOfflineStore.getState();
    expect(state.effectType).toBeNull();
    expect(state.turnPhase).toBe('tap_window');
    expect(state.players[0].cards[0].id).toBe('qa-two');
  });
});