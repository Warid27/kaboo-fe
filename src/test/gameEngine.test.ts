import { describe, it, expect } from 'vitest';
import { GameEngine, type EngineState } from '@/engine/gameEngine';
import { GameSettingsSchema, type Card, type Player, type Rank, type Suit } from '@/types/game';

const settings = GameSettingsSchema.parse({});

const c = (id: string, rank: Rank, suit: Suit = 'clubs', faceUp = false): Card => ({ id, rank, suit, faceUp });

function player(id: string, cards: Card[] = [], totalScore = 0): Player {
  return { id, name: id, avatarColor: '', cards, isHost: id === 'p0', isReady: true, score: 0, totalScore };
}

function state(overrides: Partial<EngineState> = {}): EngineState {
  return {
    players: [player('p0', [c('a1', '5'), c('a2', '6')]), player('p1', [c('b1', '7'), c('b2', '8')])],
    gamePhase: 'playing',
    turnPhase: 'draw',
    currentPlayerIndex: 0,
    drawPile: [c('d1', '2'), c('d2', '3')],
    discardPile: [c('x1', '4', 'hearts', true)],
    heldCard: null,
    kabooCalled: false,
    kabooCallerIndex: null,
    finalRoundTurnsLeft: 0,
    turnNumber: 0,
    roundNumber: 1,
    effectType: null,
    effectStep: null,
    effectPreviewCardIds: [],
    selectedCards: [],
    peekedCards: [],
    ...overrides,
  };
}

describe('GameEngine.initGame', () => {
  it('deals 4 face-down cards each, turns one card up on the discard pile and keeps total scores', () => {
    const players = [player('p0', [], 30), player('p1'), player('p2')];
    const s = GameEngine.initGame(players, settings, 2);
    expect(s.players.map((p) => p.cards.length)).toEqual([4, 4, 4]);
    expect(s.players.flatMap((p) => p.cards).every((card) => !card.faceUp)).toBe(true);
    expect(s.players[0].totalScore).toBe(30);
    expect(s.players.every((p) => p.score === 0 && p.isReady === false)).toBe(true);
    expect(s.discardPile).toHaveLength(1);
    expect(s.discardPile[0].faceUp).toBe(true);
    expect(s.drawPile).toHaveLength(54 - 12 - 1);
    expect(s).toMatchObject({ gamePhase: 'dealing', turnPhase: 'draw', currentPlayerIndex: 0, roundNumber: 2, kabooCalled: false });
  });

  it('uses every card of the deck exactly once', () => {
    const s = GameEngine.initGame([player('p0'), player('p1')], settings, 1);
    const ids = [...s.players.flatMap((p) => p.cards), ...s.discardPile, ...s.drawPile].map((card) => card.id);
    expect(ids).toHaveLength(54);
    expect(new Set(ids).size).toBe(54);
  });
});

describe('GameEngine drawing', () => {
  it('drawCard takes the top of the draw pile face up and moves to the action phase', () => {
    const s = GameEngine.drawCard(state());
    expect(s.heldCard).toMatchObject({ id: 'd1', faceUp: true });
    expect(s.drawPile.map((card) => card.id)).toEqual(['d2']);
    expect(s.turnPhase).toBe('action');
  });

  it('drawCard does nothing outside the draw phase or with an empty pile', () => {
    const notDraw = state({ turnPhase: 'action' });
    expect(GameEngine.drawCard(notDraw)).toBe(notDraw);
    const empty = state({ drawPile: [] });
    expect(GameEngine.drawCard(empty)).toBe(empty);
  });

  it('drawFromDiscard takes the top discard', () => {
    const s = GameEngine.drawFromDiscard(state());
    expect(s.heldCard?.id).toBe('x1');
    expect(s.discardPile).toEqual([]);
    expect(s.turnPhase).toBe('action');
  });

  it('drawFromDiscard does nothing with an empty discard pile', () => {
    const empty = state({ discardPile: [] });
    expect(GameEngine.drawFromDiscard(empty)).toBe(empty);
  });
});

describe('GameEngine swap and discard', () => {
  const holding = (rank: Rank) => state({ turnPhase: 'action', heldCard: c('h1', rank, 'spades', true) });

  it('swapCard puts the held card face down in the hand and discards the old card face up', () => {
    const s = GameEngine.swapCard(holding('2'), 0, 'a1');
    expect(s.players[0].cards[0]).toMatchObject({ id: 'h1', faceUp: false });
    expect(s.discardPile.at(-1)).toMatchObject({ id: 'a1', faceUp: true });
    expect(s.heldCard).toBeNull();
    expect(s.turnPhase).toBe('end_turn');
    expect(s.effectType).toBeNull();
  });

  it('swapping out an effect card triggers that card\'s effect', () => {
    const before = holding('2');
    before.players[0].cards[0] = c('a1', 'J');
    const s = GameEngine.swapCard(before, 0, 'a1');
    expect(s).toMatchObject({ turnPhase: 'effect', effectType: 'blind_swap', effectStep: 'select' });
  });

  it('swapCard skips effects when effect cards are turned off', () => {
    const before = holding('2');
    before.players[0].cards[0] = c('a1', 'K');
    expect(GameEngine.swapCard(before, 0, 'a1', false)).toMatchObject({ turnPhase: 'end_turn', effectType: null });
  });

  it('swapCard ignores an unknown card id and does not change other players', () => {
    const before = holding('2');
    expect(GameEngine.swapCard(before, 0, 'nope')).toBe(before);
    const s = GameEngine.swapCard(before, 0, 'a2');
    expect(s.players[1]).toBe(before.players[1]);
    expect(before.players[0].cards[1].id).toBe('a2');
  });

  it('discardHeldCard with an effect card enters the effect phase', () => {
    expect(GameEngine.discardHeldCard(holding('9'))).toMatchObject({
      turnPhase: 'effect',
      effectType: 'peek_opponent',
      heldCard: null,
    });
    expect(GameEngine.discardHeldCard(holding('4'))).toMatchObject({ turnPhase: 'end_turn', effectType: null });
  });

  it('discardHeldCard does nothing without a held card', () => {
    const s = state({ turnPhase: 'action' });
    expect(GameEngine.discardHeldCard(s)).toBe(s);
  });
});

describe('GameEngine turns and KABOO', () => {
  it('endTurn passes the turn to the next player and wraps around', () => {
    const s = GameEngine.endTurn(state({ currentPlayerIndex: 1, turnPhase: 'end_turn', turnNumber: 4 }));
    expect(s).toMatchObject({ currentPlayerIndex: 0, turnPhase: 'draw', turnNumber: 5, gamePhase: 'playing' });
  });

  it('endTurn with an empty draw pile ends the round (auto KABOO)', () => {
    const s = GameEngine.endTurn(state({ drawPile: [] }));
    expect(s).toMatchObject({ gamePhase: 'reveal', kabooCalled: true, kabooCallerIndex: -1, finalRoundTurnsLeft: 0 });
  });

  it('callKaboo gives every other player one more turn', () => {
    const s = GameEngine.callKaboo(state({ players: [player('p0'), player('p1'), player('p2')] }), 0);
    expect(s).toMatchObject({ kabooCalled: true, kabooCallerIndex: 0, gamePhase: 'kaboo_final', finalRoundTurnsLeft: 2 });
  });

  it('a second KABOO call is ignored', () => {
    const called = GameEngine.callKaboo(state(), 0);
    expect(GameEngine.callKaboo(called, 1)).toBe(called);
  });

  it('the final round counts down and then reveals', () => {
    let s = GameEngine.callKaboo(state({ players: [player('p0'), player('p1'), player('p2')] }), 0);
    s = GameEngine.endTurn(s);
    expect(s).toMatchObject({ gamePhase: 'kaboo_final', finalRoundTurnsLeft: 1, currentPlayerIndex: 1 });
    s = GameEngine.endTurn(s);
    expect(s).toMatchObject({ gamePhase: 'reveal', finalRoundTurnsLeft: 0 });
  });
});

describe('GameEngine scoring', () => {
  const hand = (...ranks: Rank[]) => ranks.map((r, i) => c(`${r}${i}`, r));

  it('sums each hand, reveals all cards and adds to the running total', () => {
    const s = state({ players: [player('p0', hand('A', '2'), 10), player('p1', [c('k', 'K', 'hearts'), c('j', 'joker', 'joker')], 5)] });
    const { players, matchOver } = GameEngine.calculateScores(s, settings);
    expect(players.map((p) => p.score)).toEqual([3, -1]);
    expect(players.map((p) => p.totalScore)).toEqual([13, 4]);
    expect(players.flatMap((p) => p.cards).every((card) => card.faceUp)).toBe(true);
    expect(matchOver).toBe(false);
  });

  it('no penalty when the KABOO caller has the strictly lowest score', () => {
    const s = state({ players: [player('p0', hand('A')), player('p1', hand('5'))], kabooCallerIndex: 0 });
    expect(GameEngine.calculateScores(s, settings).players[0].score).toBe(1);
  });

  it('adds 20 to the KABOO caller on a tie', () => {
    const s = state({ players: [player('p0', hand('5')), player('p1', hand('5'))], kabooCallerIndex: 0 });
    expect(GameEngine.calculateScores(s, settings).players.map((p) => p.score)).toEqual([25, 5]);
  });

  it('adds 20 to the KABOO caller when someone else is lower', () => {
    const s = state({ players: [player('p0', hand('5')), player('p1', hand('A')), player('p2', hand('9'))], kabooCallerIndex: 2 });
    expect(GameEngine.calculateScores(s, settings).players.map((p) => p.score)).toEqual([5, 1, 29]);
  });

  it('applies no penalty after an auto KABOO (empty deck)', () => {
    const s = state({ players: [player('p0', hand('9')), player('p1', hand('A'))], kabooCallerIndex: -1 });
    expect(GameEngine.calculateScores(s, settings).players.map((p) => p.score)).toEqual([9, 1]);
  });

  it('ends the match once any total reaches the target score', () => {
    const s = state({ players: [player('p0', hand('5'), 95), player('p1', hand('A'))] });
    expect(GameEngine.calculateScores(s, settings).matchOver).toBe(true);
    const lower = GameEngine.calculateScores(s, GameSettingsSchema.parse({ targetScore: '150' }));
    expect(lower.matchOver).toBe(false);
  });

  it('revealAllCards sets the reveal phase with scored players', () => {
    const s = GameEngine.revealAllCards(state(), settings);
    expect(s.gamePhase).toBe('reveal');
    expect(s.players.map((p) => p.score)).toEqual([11, 15]);
  });
});
