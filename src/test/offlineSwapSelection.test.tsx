import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOfflineStore, resetStore } from '@/store/offlineStore';
import type { Card, Player } from '@/types/game';

function card(id: string, rank: string, suit: string = 'hearts'): Card {
  return { id, rank: rank as Card['rank'], suit: suit as Card['suit'], faceUp: false };
}

function player(id: string, name: string, cards: Card[]): Player {
  return { id, name, avatarColor: '', cards, isHost: id === 'p0', isReady: true, score: 0, totalScore: 0 };
}

function setup(effectType: 'semi_blind_swap' | 'full_vision_swap', currentPlayerIndex = 0) {
  vi.useFakeTimers();
  resetStore();
  const own = [card('own-1', '10'), card('own-2', '2')];
  const opp = [card('opp-1', '5'), card('opp-2', '6')];
  useOfflineStore.setState({
    players: [player('p0', 'You', own), player('p1', 'Bot', opp)],
    gamePhase: 'playing',
    currentPlayerIndex,
    turnPhase: 'effect',
    effectType,
    effectStep: 'select',
    selectedCards: [],
    effectPreviewCardIds: [],
    showEffectOverlay: true,
    settings: { turnTimer: '30', mattsPairsRule: false, useEffectCards: true, numPlayers: 2, botDifficulty: 'medium', targetScore: '100' },
  });
  return { own, opp };
}

describe('Q semi_blind_swap selection state (ANY)', () => {
  beforeEach(() => { vi.useRealTimers(); });

  it('previews ANY card (own or opponent) and confirms with ANY distinct target', () => {
    const { own, opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    // Opponent preview -> own target
    s().selectCard(opp[0].id);
    let st = s();
    expect(st.effectStep).toBe('preview');
    expect(st.effectPreviewCardIds).toEqual([opp[0].id]);
    expect(st.selectedCards).toEqual([]);
    s().selectCard(own[0].id);
    st = s();
    expect(st.selectedCards).toEqual([own[0].id]);
    s().confirmEffect();
    st = s();
    expect(st.players[0].cards.find(c => c.id === opp[0].id)).toBeDefined();
    expect(st.players[1].cards.find(c => c.id === own[0].id)).toBeDefined();
    expect(st.effectType).toBeNull();
    expect(st.effectStep).toBeNull();
    expect(st.effectPreviewCardIds).toEqual([]);
    expect(st.selectedCards).toEqual([]);
    expect(st.turnPhase).toBe('tap_window');
  });

  it('allows same-owner swaps: own preview -> own target, opponent preview -> opponent target', () => {
    const { own, opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    // Own preview -> own target (same owner)
    s().selectCard(own[0].id);
    expect(s().effectPreviewCardIds).toEqual([own[0].id]);
    expect(s().effectStep).toBe('preview');
    // Same card cannot be its own target
    s().selectCard(own[0].id);
    expect(s().selectedCards).toEqual([]);
    s().selectCard(own[1].id);
    expect(s().selectedCards).toEqual([own[1].id]);
    s().confirmEffect();
    let st = s();
    expect(st.players[0].cards.map(c => c.id)).toEqual([own[1].id, own[0].id]);
    expect(st.effectType).toBeNull();

    // Opponent preview -> opponent target (independent setup)
    setup('semi_blind_swap');
    s().selectCard(opp[0].id);
    s().selectCard(opp[1].id);
    expect(s().selectedCards).toEqual([opp[1].id]);
    s().confirmEffect();
    st = s();
    expect(st.players[1].cards.map(c => c.id)).toEqual([opp[1].id, opp[0].id]);
    expect(st.effectType).toBeNull();
  });

  it('still accepts cross-owner selection (regression guard)', () => {
    const { own, opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    s().selectCard(own[0].id);
    s().selectCard(opp[0].id);
    expect(s().selectedCards).toEqual([opp[0].id]);
    s().confirmEffect();
    const st = s();
    expect(st.players[0].cards.find(c => c.id === opp[0].id)).toBeDefined();
    expect(st.players[1].cards.find(c => c.id === own[0].id)).toBeDefined();
  });

  it('blocks incomplete confirm and allows re-selecting target', () => {
    const { own, opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    s().selectCard(opp[0].id);
    s().confirmEffect();
    expect(s().effectType).toBe('semi_blind_swap');
    expect(s().turnPhase).toBe('effect');
    s().selectCard(own[0].id);
    s().selectCard(own[1].id);
    expect(s().selectedCards).toEqual([own[1].id]);
  });

  it('clears preview on decline/skip', () => {
    const { opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    s().selectCard(opp[0].id);
    expect(s().effectPreviewCardIds).toEqual([opp[0].id]);
    s().declineEffect();
    const st = s();
    expect(st.effectPreviewCardIds).toEqual([]);
    expect(st.effectType).toBeNull();
  });

  it('blocks confirm with unknown, duplicate, or invalid ids', () => {
    const { own, opp } = setup('semi_blind_swap');
    const s = useOfflineStore.getState;
    s().selectCard(opp[0].id);
    s().selectCard(own[0].id);
    // Unknown preview id
    useOfflineStore.setState({ effectPreviewCardIds: ['ghost-card'] });
    s().confirmEffect();
    expect(s().effectType).toBe('semi_blind_swap');
    expect(s().players[0].cards.map(c => c.id)).toEqual([own[0].id, own[1].id]);
    // Same card as preview and target
    useOfflineStore.setState({ effectPreviewCardIds: [own[0].id], selectedCards: [own[0].id] });
    s().confirmEffect();
    expect(s().effectType).toBe('semi_blind_swap');
    // selectCard ignores unknown ids entirely
    setup('semi_blind_swap');
    s().selectCard('ghost-card');
    expect(s().effectPreviewCardIds).toEqual([]);
    expect(s().effectStep).toBe('select');
  });

  it('bot case: ANY selection works regardless of currentPlayerIndex', () => {
    const { own, opp } = setup('semi_blind_swap', 1);
    const s = useOfflineStore.getState;
    // Bot previews own card, targets opponent card
    s().selectCard(own[0].id);
    expect(s().effectPreviewCardIds).toEqual([own[0].id]);
    s().selectCard(opp[0].id);
    expect(s().selectedCards).toEqual([opp[0].id]);
    s().confirmEffect();
    const st = s();
    expect(st.players[0].cards.find(c => c.id === opp[0].id)).toBeDefined();
    expect(st.players[1].cards.find(c => c.id === own[0].id)).toBeDefined();
    expect(st.effectType).toBeNull();
  });
});

describe('K full_vision_swap selection validation (ANY)', () => {
  beforeEach(() => { vi.useRealTimers(); });

  it('accepts any two distinct cards (own+opponent) and confirms swap', () => {
    const { own, opp } = setup('full_vision_swap');
    const s = useOfflineStore.getState;
    s().selectCard(own[0].id);
    expect(s().selectedCards).toEqual([own[0].id]);
    expect(s().effectStep).toBe('select');
    s().selectCard(opp[0].id);
    let st = s();
    expect(st.selectedCards).toEqual([own[0].id, opp[0].id]);
    expect(st.effectStep).toBe('preview');
    expect(st.effectPreviewCardIds).toEqual([own[0].id, opp[0].id]);
    s().confirmEffect();
    st = s();
    expect(st.players[0].cards.find(c => c.id === opp[0].id)).toBeDefined();
    expect(st.players[1].cards.find(c => c.id === own[0].id)).toBeDefined();
    expect(st.effectPreviewCardIds).toEqual([]);
    expect(st.turnPhase).toBe('tap_window');
  });

  it('accepts same-owner pairs and toggles duplicate selection', () => {
    const { own, opp } = setup('full_vision_swap');
    const s = useOfflineStore.getState;
    // Two own cards
    s().selectCard(own[0].id);
    s().selectCard(own[1].id);
    let st = s();
    expect(st.selectedCards).toEqual([own[0].id, own[1].id]);
    expect(st.effectStep).toBe('preview');
    s().confirmEffect();
    st = s();
    expect(st.players[0].cards.map(c => c.id)).toEqual([own[1].id, own[0].id]);
    expect(st.effectType).toBeNull();

    // Two opponent cards (independent setup)
    setup('full_vision_swap');
    s().selectCard(opp[0].id);
    s().selectCard(opp[1].id);
    expect(s().selectedCards).toEqual([opp[0].id, opp[1].id]);
    s().confirmEffect();
    st = s();
    expect(st.players[1].cards.map(c => c.id)).toEqual([opp[1].id, opp[0].id]);
    expect(st.effectType).toBeNull();

    // Toggle: selecting an already-selected card removes it
    setup('full_vision_swap');
    s().selectCard(own[0].id);
    s().selectCard(own[0].id);
    expect(s().selectedCards).toEqual([]);
    expect(s().effectStep).toBe('select');
  });

  it('blocks invalid/incomplete confirm and ignores unknown ids', () => {
    const { own, opp } = setup('full_vision_swap');
    const s = useOfflineStore.getState;
    s().selectCard(own[0].id);
    s().confirmEffect();
    expect(s().effectType).toBe('full_vision_swap');
    expect(s().players[0].cards.map(c => c.id)).toEqual([own[0].id, own[1].id]);
    // Duplicate id pair is invalid
    useOfflineStore.setState({ selectedCards: [own[0].id, own[0].id], effectPreviewCardIds: [own[0].id, own[0].id], effectStep: 'preview' });
    s().confirmEffect();
    expect(s().effectType).toBe('full_vision_swap');
    // Unknown id pair is invalid
    useOfflineStore.setState({ selectedCards: ['ghost-card', opp[0].id], effectPreviewCardIds: ['ghost-card', opp[0].id], effectStep: 'preview' });
    s().confirmEffect();
    expect(s().effectType).toBe('full_vision_swap');
    expect(s().players[1].cards.map(c => c.id)).toEqual([opp[0].id, opp[1].id]);
    // selectCard ignores unknown ids
    setup('full_vision_swap');
    s().selectCard('ghost-card');
    expect(s().selectedCards).toEqual([]);
  });

  it('clears preview on decline/skip and ignores re-select in preview', () => {
    const { own, opp } = setup('full_vision_swap');
    const s = useOfflineStore.getState;
    s().selectCard(opp[0].id);
    s().selectCard(own[0].id);
    expect(s().effectStep).toBe('preview');
    s().selectCard(opp[1].id);
    expect(s().selectedCards).toEqual([opp[0].id, own[0].id]);
    s().declineEffect();
    expect(s().effectPreviewCardIds).toEqual([]);
    expect(s().effectType).toBeNull();
  });

  it('bot case: ANY pair works regardless of currentPlayerIndex', () => {
    const { own, opp } = setup('full_vision_swap', 1);
    const s = useOfflineStore.getState;
    s().selectCard(opp[0].id);
    s().selectCard(opp[1].id);
    expect(s().effectStep).toBe('preview');
    s().confirmEffect();
    const st = s();
    expect(st.players[1].cards.map(c => c.id)).toEqual([opp[1].id, opp[0].id]);
    expect(st.effectType).toBeNull();
    expect(own.length).toBe(2);
  });
});
