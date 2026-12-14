import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  calculateScore,
  createCard,
  createDeck,
  dealCards,
  getCardValue,
  getEffectDescription,
  getEffectName,
  getEffectType,
  getKabooCardValue,
  getSuitToken,
  hasEffect,
  isRedSuit,
  shuffleDeck,
} from '@/lib/cardUtils';
import type { Card, Rank, Suit } from '@/types/game';

const card = (rank: Rank, suit: Suit): Card => ({ id: `${rank}-${suit}`, rank, suit, faceUp: false });

describe('cardUtils: deck', () => {
  afterEach(() => vi.restoreAllMocks());

  it('builds a 54-card deck: 52 standard cards plus 2 jokers', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(54);
    expect(deck.filter((c) => c.rank === 'joker')).toHaveLength(2);
    for (const suit of ['hearts', 'diamonds', 'clubs', 'spades'] as const) {
      expect(deck.filter((c) => c.suit === suit)).toHaveLength(13);
    }
    expect(deck.every((c) => c.faceUp === false)).toBe(true);
  });

  it('gives every card in a deck a unique id', () => {
    const deck = createDeck();
    expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
  });

  it('createCard starts face down and keeps rank and suit', () => {
    const c = createCard('Q', 'hearts');
    expect(c).toMatchObject({ rank: 'Q', suit: 'hearts', faceUp: false });
    expect(c.id.startsWith('Q-hearts-')).toBe(true);
  });

  it('shuffleDeck returns a new array with the same cards and leaves the input untouched', () => {
    const deck = createDeck();
    const before = deck.map((c) => c.id);
    const shuffled = shuffleDeck(deck);
    expect(shuffled).not.toBe(deck);
    expect(deck.map((c) => c.id)).toEqual(before);
    expect([...shuffled.map((c) => c.id)].sort()).toEqual([...before].sort());
  });

  it('shuffleDeck follows Math.random (Fisher-Yates)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const deck = [card('A', 'clubs'), card('2', 'clubs'), card('3', 'clubs')];
    // With random() = 0 every element swaps with index 0: [A,2,3] -> [3,2,A] -> [2,3,A]
    expect(shuffleDeck(deck).map((c) => c.rank)).toEqual(['2', '3', 'A']);
  });
});

describe('cardUtils: dealing', () => {
  it('deals round-robin, one card per player per pass', () => {
    const deck = createDeck();
    const { hands, remaining } = dealCards(deck, 3);
    expect(hands).toHaveLength(3);
    expect(hands.every((h) => h.length === 4)).toBe(true);
    expect(hands[0][0]).toBe(deck[0]);
    expect(hands[1][0]).toBe(deck[1]);
    expect(hands[2][0]).toBe(deck[2]);
    expect(hands[0][1]).toBe(deck[3]);
    expect(remaining).toHaveLength(54 - 12);
    expect(remaining[0]).toBe(deck[12]);
  });

  it('respects a custom hand size', () => {
    const { hands, remaining } = dealCards(createDeck(), 2, 6);
    expect(hands.map((h) => h.length)).toEqual([6, 6]);
    expect(remaining).toHaveLength(42);
  });

  it('stops dealing when the deck runs out instead of inserting undefined cards', () => {
    const deck = [card('A', 'clubs'), card('2', 'clubs'), card('3', 'clubs')];
    const { hands, remaining } = dealCards(deck, 2, 4);
    expect(hands[0]).toHaveLength(2);
    expect(hands[1]).toHaveLength(1);
    expect(hands.flat().every(Boolean)).toBe(true);
    expect(remaining).toEqual([]);
  });
});

describe('cardUtils: values and scoring', () => {
  it.each([
    ['joker', -1],
    ['A', 1],
    ['2', 2],
    ['10', 10],
    ['J', 11],
    ['Q', 12],
    ['K', 13],
  ] as const)('getCardValue(%s) = %i', (rank, value) => {
    expect(getCardValue(rank)).toBe(value);
  });

  it.each(['J', 'Q', 'K'] as const)('red %s is worth 0 and black %s keeps its face value', (rank) => {
    expect(getKabooCardValue(card(rank, 'hearts'))).toBe(0);
    expect(getKabooCardValue(card(rank, 'diamonds'))).toBe(0);
    expect(getKabooCardValue(card(rank, 'clubs'))).toBe(getCardValue(rank));
    expect(getKabooCardValue(card(rank, 'spades'))).toBe(getCardValue(rank));
  });

  it('red number cards keep their face value', () => {
    expect(getKabooCardValue(card('7', 'hearts'))).toBe(7);
    expect(getKabooCardValue(card('A', 'diamonds'))).toBe(1);
  });

  it('calculateScore sums Kaboo values, including negative jokers', () => {
    expect(calculateScore([])).toBe(0);
    expect(calculateScore([card('joker', 'joker'), card('joker', 'joker')])).toBe(-2);
    expect(
      calculateScore([card('K', 'hearts'), card('K', 'spades'), card('5', 'clubs'), card('joker', 'joker')]),
    ).toBe(0 + 13 + 5 - 1);
  });

  it('isRedSuit is true only for hearts and diamonds', () => {
    expect(isRedSuit('hearts')).toBe(true);
    expect(isRedSuit('diamonds')).toBe(true);
    expect(isRedSuit('clubs')).toBe(false);
    expect(isRedSuit('spades')).toBe(false);
    expect(isRedSuit('joker')).toBe(false);
  });

  it('getSuitToken maps each suit to its symbol', () => {
    expect(getSuitToken('hearts')).toBe('♥');
    expect(getSuitToken('diamonds')).toBe('♦');
    expect(getSuitToken('clubs')).toBe('♣');
    expect(getSuitToken('spades')).toBe('♠');
    expect(getSuitToken('joker')).toBe('🃏');
  });
});

describe('cardUtils: effects', () => {
  it.each([
    ['7', 'peek_own'],
    ['8', 'peek_own'],
    ['9', 'peek_opponent'],
    ['10', 'peek_opponent'],
    ['J', 'blind_swap'],
    ['Q', 'semi_blind_swap'],
    ['K', 'full_vision_swap'],
  ] as const)('%s triggers %s', (rank, effect) => {
    expect(getEffectType(rank)).toBe(effect);
    expect(hasEffect(rank)).toBe(true);
    expect(getEffectName(effect)).not.toBe('');
    expect(getEffectDescription(effect)).not.toBe('');
  });

  it.each(['A', '2', '3', '4', '5', '6', 'joker'] as const)('%s has no effect', (rank) => {
    expect(getEffectType(rank)).toBeNull();
    expect(hasEffect(rank)).toBe(false);
  });

  it('returns empty strings for no effect', () => {
    expect(getEffectName(null)).toBe('');
    expect(getEffectDescription(null)).toBe('');
  });
});
