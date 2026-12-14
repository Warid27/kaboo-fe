import { describe, it, expect, beforeEach } from 'vitest';
import { useStatsStore } from '@/store/statsStore';

describe('statsStore', () => {
  beforeEach(() => useStatsStore.getState().resetStats());

  it('starts empty', () => {
    const s = useStatsStore.getState();
    expect(s).toMatchObject({
      gamesPlayed: 0,
      gamesWon: 0,
      totalRoundsPlayed: 0,
      bestScore: null,
      kaboosCalled: 0,
      kaboosSuccessful: 0,
      lifetimeScore: 0,
    });
  });

  it('recordRound counts the round and keeps the lowest score as best', () => {
    const { recordRound } = useStatsStore.getState();
    recordRound(12, false, false, false);
    recordRound(4, true, true, true);
    recordRound(9, false, true, false);
    const s = useStatsStore.getState();
    expect(s.totalRoundsPlayed).toBe(3);
    expect(s.gamesWon).toBe(1);
    expect(s.bestScore).toBe(4);
    expect(s.kaboosCalled).toBe(2);
    expect(s.kaboosSuccessful).toBe(1);
    expect(s.lifetimeScore).toBe(25);
  });

  it('recordRound accepts a negative best score', () => {
    useStatsStore.getState().recordRound(-2, true, false, false);
    expect(useStatsStore.getState().bestScore).toBe(-2);
  });

  it('resetStats clears everything', () => {
    useStatsStore.getState().recordRound(3, true, true, true);
    useStatsStore.getState().resetStats();
    expect(useStatsStore.getState()).toMatchObject({
      gamesWon: 0,
      totalRoundsPlayed: 0,
      bestScore: null,
      kaboosCalled: 0,
      kaboosSuccessful: 0,
      lifetimeScore: 0,
    });
  });

  it('persists to localStorage under "kaboo-stats"', () => {
    useStatsStore.getState().recordRound(5, true, false, false);
    const saved = JSON.parse(window.localStorage.getItem('kaboo-stats') ?? '{}');
    expect(saved.state).toMatchObject({ totalRoundsPlayed: 1, bestScore: 5, gamesWon: 1 });
  });
});
