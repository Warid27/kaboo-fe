import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetStore, useOfflineStore } from '@/store/offlineStore';

describe('Offline lobby settings survive game start', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
  });
  afterEach(() => {
    vi.clearAllTimers();
    resetStore();
    vi.useRealTimers();
  });

  it.each(['easy', 'medium', 'hard'] as const)('retains %s difficulty and the selected game configuration', (difficulty) => {
    const store = useOfflineStore.getState();
    store.setPlayerName('QA Player');
    store.updateSettings({ botDifficulty: difficulty, numPlayers: 2, useEffectCards: false, mattsPairsRule: true });
    const expected = { ...useOfflineStore.getState().settings };
    store.startOfflineGame();
    expect(useOfflineStore.getState().settings).toEqual(expected);
    expect(useOfflineStore.getState().playerName).toBe('QA Player');
    expect(useOfflineStore.getState().players).toHaveLength(2);
    expect(useOfflineStore.getState().players[0].name).toBe('QA Player');
    vi.advanceTimersByTime(2000);
    expect(useOfflineStore.getState().gamePhase).toBe('initial_look');
    expect(useOfflineStore.getState().settings).toEqual(expected);
  });
});
