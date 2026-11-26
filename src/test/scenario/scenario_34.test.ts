import { useOfflineStore } from '../../store/offlineStore';
import { resetStore } from '../../store/offlineStore';
import { getBotTapDelay } from '../../lib/botAI';

/**
 * openTapWindow schedules a bot tap in a setTimeout(delay) with
 * delay draws from getBotTapDelay(difficulty) (botAI.ts, Math.random)
 * and a separate botShouldTap pass where each matching known card
 * independently passes config.tapChance (easy 0.5, hard 0.95).
 *
 * Nothing in production is seeded, so this file mocks Math.random
 * per-test to make the effective delay and tapChance outcome
 * deterministic. The [0,1) mock value is documented below; it must
 * stay inside [0,1) because getBotTapDelay uses it as a uniform
 * fraction and botShouldTap compares it against tapChance.
 *
 * Timer lifecycle notes (offlineStore.openTapWindow):
 *  - Bot tap timer: `if (tapState?.phase === 'window')` — fires once,
 *    transitions phase window -> selecting, then confirmTapDiscard()
 *    leaves phase 'swapping' when the tapped card belongs to a bot.
 *  - Auto-finalize timer (3000ms) only finalizes
 *    phase 'window' or 'swapping' -> finalizeTap() sets tapState null.
 *    A bot tap that landed in 'swapping' IS auto-finalized at 3000ms,
 *    so the 'swapping' assertions below are checked strictly before
 *    3000ms elapse. Easy delay is 2000-3000ms, so its tap and the
 *    3000ms auto-finalize race; only the post-window outcome is
 *    asserted for easy.
 */
describe('Scenario 34: Bot Tap Timing (Reaction Speed)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllTimers();
  });
  test('Hard bot does not tap when tapChance roll fails (window closes)', async () => {
    // Math.random() === 0.99 => tapChance 0.95 fails (0.99 >= 0.95), so
    // no bot tap timer is ever scheduled; auto-finalize closes the
    // window at 3000ms. This is the production failure mode behind
    // the original 'window' after 1000ms flake, pinned deterministically.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    // 0.99 is not the delay here, but it must stay inside [0,1):
    // getBotTapDelay would compute 200 + 0.99*600 ~ 794ms (in range).
    expect(getBotTapDelay('hard')).toBeCloseTo(794, 0);

    const store = useOfflineStore.getState();
    useOfflineStore.setState({
      players: [
        { id: 'p1', name: 'Player 1', avatarColor: '#FF0000', cards: [], isHost: true, isReady: true, score: 0, totalScore: 0 },
        { id: 'bot1', name: 'Hard Bot', avatarColor: '#00FF00', cards: [
          { id: 'bot-c1', rank: '6', suit: 'hearts', faceUp: false }
        ], isHost: false, isReady: true, score: 0, totalScore: 0 },
      ],
      discardPile: [
        { id: 'd1', rank: '6', suit: 'spades', faceUp: true }
      ],
      botMemories: {
        'bot1': { knownCards: { 'bot-c1': { value: 6, turnLearned: 1 } } }
      },
      gamePhase: 'playing',
      currentPlayerIndex: 0,
      settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'hard', targetScore: '100' }
    });

    store.openTapWindow(0);
    vi.advanceTimersByTime(1000);
    expect(useOfflineStore.getState().tapState?.phase).toBe('window');
    expect(useOfflineStore.getState().players[1].cards.length).toBe(1);

    vi.advanceTimersByTime(2000);
    expect(useOfflineStore.getState().tapState).toBeNull();
  });

  test('Hard bot should tap very quickly (0.2-0.8s)', async () => {
    // Deterministic: Math.random() === 0 => delay = tapMinDelay = 200ms
    // (hard), and 0 < 0.95 => botShouldTap succeeds. Unmocked, tapChance
    // 0.95 plus memory filter still made ~5% of runs never schedule a
    // tap, leaving phase stuck at 'window' after 1000ms (#9 failure).
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(getBotTapDelay('hard')).toBe(200);

    const store = useOfflineStore.getState();

    // Setup: Bot has a matching card in hand
    useOfflineStore.setState({
      players: [
        { id: 'p1', name: 'Player 1', avatarColor: '#FF0000', cards: [], isHost: true, isReady: true, score: 0, totalScore: 0 },
        { id: 'bot1', name: 'Hard Bot', avatarColor: '#00FF00', cards: [
          { id: 'bot-c1', rank: '6', suit: 'hearts', faceUp: false }
        ], isHost: false, isReady: true, score: 0, totalScore: 0 },
      ],
      discardPile: [
        { id: 'd1', rank: '6', suit: 'spades', faceUp: true }
      ],
      botMemories: {
        'bot1': { knownCards: { 'bot-c1': { value: 6, turnLearned: 1 } } }
      },
      gamePhase: 'playing',
      currentPlayerIndex: 0,
      settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'hard', targetScore: '100' }
    });

    // 1. Open tap window
    store.openTapWindow(0);

    // Verify tap state is in window phase
    expect(useOfflineStore.getState().tapState?.phase).toBe('window');

    // 2. Advance 100ms - should not have tapped yet (delay is 200ms)
    vi.advanceTimersByTime(100);
    expect(useOfflineStore.getState().tapState?.phase).toBe('window');

    // 3. Advance to 800ms - should have tapped by now (max delay for hard is 800ms).
    // Bot tapped a card that is NOT theirs (discarderIndex 0, bot index 1).
    // In confirmTapDiscard: if (pi !== 0) swapTargets.push(pi);
    // Bot is index 1, so pi=1. 1 !== 0, so it pushes 1 to swapTargets.
    // Thus phase becomes 'swapping'.
    vi.advanceTimersByTime(700);
    expect(useOfflineStore.getState().tapState?.phase).toBe('swapping');
    // Bot tap timer fired at 200ms; auto-finalize is 3000ms, so
    // 'swapping' must still hold here (checked < 3000ms elapsed).
    expect(useOfflineStore.getState().players[1].cards.length).toBe(0); // Card was removed from bot
  });

  test('Easy bot should tap slowly (2-3s)', async () => {
    // Deterministic: Math.random() === 0 => delay = tapMinDelay = 2000ms
    // (easy), and 0 < 0.5 => botShouldTap succeeds. Unmocked, easy
    // tapChance 0.5 meant ~50% of runs never scheduled a tap; the old
    // weak assertion passed anyway, so this also pins the scheduled case.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(getBotTapDelay('easy')).toBe(2000);

    const store = useOfflineStore.getState();

    // Setup: Bot has a matching card in hand
    useOfflineStore.setState({
      players: [
        { id: 'p1', name: 'Player 1', avatarColor: '#FF0000', cards: [], isHost: true, isReady: true, score: 0, totalScore: 0 },
        { id: 'bot1', name: 'Easy Bot', avatarColor: '#00FF00', cards: [
          { id: 'bot-c1', rank: '6', suit: 'hearts', faceUp: false }
        ], isHost: false, isReady: true, score: 0, totalScore: 0 },
      ],
      discardPile: [
        { id: 'd1', rank: '6', suit: 'spades', faceUp: true }
      ],
      botMemories: {
        'bot1': { knownCards: { 'bot-c1': { value: 6, turnLearned: 1 } } }
      },
      gamePhase: 'playing',
      currentPlayerIndex: 0,
      settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'easy', targetScore: '100' }
    });

    // 1. Open tap window
    store.openTapWindow(0);

    // 2. Advance 1.5s - should not have tapped yet (delay is 2000ms)
    vi.advanceTimersByTime(1500);
    expect(useOfflineStore.getState().tapState?.phase).toBe('window');

    // 3. Advance to 2.1s total: past the 2000ms tap timer, strictly
    // before the 3000ms auto-finalize, so 'swapping' must hold.
    vi.advanceTimersByTime(600);
    expect(useOfflineStore.getState().tapState?.phase).toBe('swapping');
    expect(useOfflineStore.getState().players[1].cards.length).toBe(0);

    // 4. Advance past 3000ms: auto-finalize closes 'swapping' -> null.
    // (with real randomness the 2-3s tap raced this timer; with the
    // mocked 2000ms delay the ordering is deterministic.)
    vi.advanceTimersByTime(1000);
    expect(useOfflineStore.getState().tapState).toBeNull();
  });
});
