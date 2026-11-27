import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { OfflineGameBoard } from '@/components/game/OfflineGameBoard';
import { createCard } from '@/lib/cardUtils';
import { DEFAULT_KEY_BINDINGS, useSettingsStore } from '@/store/settingsStore';

vi.mock('@/hooks/useOfflineGame', () => ({ useOfflineGame: () => useOfflineStore() }));
vi.mock('@/components/game/GameBoardLayout', () => ({ GameBoardLayout: () => null }));

const get = useOfflineStore.getState;
function setup() {
  get().updateSettings({ numPlayers: 2, turnTimer: '15', useEffectCards: false, mattsPairsRule: true });
  get().startOfflineGame();
  const cards = [createCard('3', 'hearts'), createCard('3', 'clubs'), createCard('4', 'spades'), createCard('5', 'diamonds')];
  const drawn = createCard('2', 'clubs');
  const next = createCard('6', 'hearts');
  useOfflineStore.setState({ players: get().players.map((p,i) => i === 0 ? {...p, cards} : p), drawPile: [drawn, next], gamePhase: 'playing', turnPhase: 'draw', autoPlayBots: false, botMemories: {} });
  return { cards, drawn };
}
describe('offline pairs, timer, keyboard regression', () => {
  beforeEach(() => { vi.useFakeTimers(); resetStore(); useSettingsStore.setState({keyBindings: DEFAULT_KEY_BINDINGS}); });
  afterEach(() => { cleanup(); vi.clearAllTimers(); resetStore(); vi.useRealTimers(); });
  it('discards a valid distinct pair, retaining the drawn card and action phase', () => {
    const { cards, drawn } = setup();
    get().drawCard();
    get().selectCard(cards[0].id); get().selectCard(cards[1].id);
    expect(get().selectedCards).toEqual([cards[0].id,cards[1].id]);
    get().discardPair(cards[0].id,cards[1].id);
    expect(get().players[0].cards.map(c=>c.id)).toEqual(cards.slice(2).map(c=>c.id));
    expect(get().discardPile.slice(-2).map(c=>c.id)).toEqual(cards.slice(0,2).map(c=>c.id));
    expect(get().heldCard?.id).toBe(drawn.id);
    expect(get().turnPhase).toBe('action'); expect(get().selectedCards).toEqual([]);
  });
  it('rejects mismatched, duplicate, unknown and disabled pairs', () => {
    const { cards } = setup(); get().drawCard();
    get().discardPair(cards[0].id,cards[2].id);
    get().discardPair(cards[0].id,cards[0].id);
    get().discardPair(cards[0].id,'missing');
    get().updateSettings({mattsPairsRule:false});
    get().discardPair(cards[0].id,cards[1].id);
    expect(get().players[0].cards).toEqual(cards);
  });
  it('expires draw through a legal discard, then ends turn after TAP', () => {
    const { drawn } = setup(); get().expireTurn();
    expect(get().heldCard).toBeNull(); expect(get().discardPile.at(-1)?.id).toBe(drawn.id);
    expect(get().turnPhase).toBe('tap_window');
    get().expireTurn(); expect(get().currentPlayerIndex).toBe(0);
    get().finalizeTap(); expect(get().turnPhase).toBe('end_turn');
    get().expireTurn(); expect(get().currentPlayerIndex).toBe(1);
    expect(get().turnNumber).toBe(1);
  });
  it('does not expire a paused, bot or effect turn', () => {
    setup(); useOfflineStore.setState({isPaused:true}); get().expireTurn(); expect(get().heldCard).toBeNull();
    useOfflineStore.setState({isPaused:false,currentPlayerIndex:1}); get().expireTurn(); expect(get().heldCard).toBeNull();
    useOfflineStore.setState({currentPlayerIndex:0,turnPhase:'effect',effectType:'peek_own'}); get().expireTurn(); expect(get().effectType).toBe('peek_own');
  });
  it('board countdown really triggers expiry and pauses while paused', () => {
    const { drawn } = setup(); render(<OfflineGameBoard />);
    act(()=>get().setIsPaused(true));
    act(()=>vi.advanceTimersByTime(20000));
    expect(get().drawPile[0].id).toBe(drawn.id);
    act(()=>get().setIsPaused(false));
    for(let i=0;i<15;i++) act(()=>vi.advanceTimersByTime(1000));
    expect(get().discardPile.at(-1)?.id).toBe(drawn.id);
    expect(get().turnPhase).toBe('tap_window');
  });
  it('draw shortcut works in final round but not during announcement', () => {
    const { drawn } = setup(); renderHook(()=>useKeyboardShortcuts('offline'));
    act(()=>useOfflineStore.setState({gamePhase:'kaboo_final',showKabooAnnouncement:true}));
    fireEvent.keyDown(window,{code:'KeyD'}); expect(get().heldCard).toBeNull();
    act(()=>useOfflineStore.setState({showKabooAnnouncement:false}));
    fireEvent.keyDown(window,{code:'KeyD'}); expect(get().heldCard?.id).toBe(drawn.id);
  });
  it('number keys select cards for pairs and use effect selection rather than resolving prematurely', () => {
    const { cards } = setup(); renderHook(()=>useKeyboardShortcuts('offline')); get().drawCard();
    fireEvent.keyDown(window,{code:'Digit1'}); fireEvent.keyDown(window,{code:'Digit2'});
    expect(get().selectedCards).toEqual(cards.slice(0,2).map(c=>c.id));
    act(()=>useOfflineStore.setState({turnPhase:'effect',effectType:'blind_swap',effectStep:'select',selectedCards:[]}));
    fireEvent.keyDown(window,{code:'Digit1'});
    expect(get().selectedCards).toEqual([cards[0].id]); expect(get().effectType).toBe('blind_swap');
  });
});
