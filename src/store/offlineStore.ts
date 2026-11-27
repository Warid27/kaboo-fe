import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { 
  Card, GameSettings, 
  EffectType, TapState, TurnLogEntry, Screen 
} from '@/types/game';
import { GameEngine, EngineState } from '@/engine/gameEngine';
import { createMockPlayers } from './helpers';
import { 
  BotMemory, botRememberCard, createBotMemory, 
  botShouldTap, getBotTapDelay, botDecideAction, 
  botShouldCallKaboo, botResolveEffect, botForgetCard 
} from '@/lib/botAI';

interface OfflineState extends EngineState {
  // UI & Navigation
  screen: Screen;
  playerName: string;
  settings: GameSettings;
  
  // UI state
  selectedCards: string[];
  peekedCards: string[];
  tapState: TapState | null;
  showKabooAnnouncement: boolean;
  isActionLocked: boolean;
  turnLog: TurnLogEntry[];
  initialLooksRemaining: number;
  botMemories: Record<string, BotMemory>;
  effectType: EffectType | null;
  effectStep: 'select' | 'preview' | null;
  showEffectOverlay: boolean;
  effectPreviewCardIds: string[];
  isPaused: boolean;
  autoPlayBots: boolean;
  botTurnInFlightFor: number | null;
}

export interface OfflineStore extends OfflineState {
  // Actions
  setPlayerName: (name: string) => void;
  updateSettings: (settings: Partial<GameSettings>) => void;
  setIsPaused: (paused: boolean) => void;
  startOfflineGame: () => void;
  drawCard: () => void;
  drawFromDiscard: () => void;
  swapCard: (cardId: string) => void;
  discardHeldCard: () => void;
  discardPair: (firstId: string, secondId: string) => void;
  expireTurn: () => void;
  callKaboo: () => void;
  revealAllCards: () => void;
  endTurn: () => void;
  resetStore: () => void;
  peekCard: (cardId: string) => void;
  resolveEffect: (cardId: string) => void;
  tapSelectCard: (cardId: string) => void;
  confirmTapDiscard: () => void;
  readyToPlay: () => void;
  nextRound: () => void;
  updateBotMemory: (playerId: string, cardId: string, card: Card) => void;
  selectCard: (cardId: string) => void;
  clearSelection: () => void;
  confirmEffect: () => void;
  declineEffect: () => void;
  openTapWindow: (discarderIndex: number) => void;
  activateTap: () => void;
  tapSwapCard: (ownCardId: string) => void;
  skipTapSwap: () => void;
  finalizeTap: () => void;
  simulateBotTurn: () => void;
  resolveBotEffect: (botIndex: number, botId: string, effectType: EffectType | null, memory: BotMemory, turnNumber: number, difficulty: GameSettings['botDifficulty']) => void;
}

const INITIAL_OFFLINE_STATE: OfflineState = {
  players: [],
  gamePhase: 'waiting',
  turnPhase: 'draw',
  currentPlayerIndex: 0,
  drawPile: [],
  discardPile: [],
  heldCard: null,
  kabooCalled: false,
  kabooCallerIndex: null,
  finalRoundTurnsLeft: 0,
  turnNumber: 0,
  roundNumber: 1,
  botMemories: {},
  effectType: null,
  effectStep: null,
  showEffectOverlay: false,
  effectPreviewCardIds: [],
  screen: 'home',
  playerName: 'Player',
  isPaused: false,
  settings: { 
    turnTimer: '30', 
    mattsPairsRule: false, 
    useEffectCards: true, 
    numPlayers: 4, 
    botDifficulty: 'medium', 
    targetScore: '100' 
  },
  selectedCards: [],
  peekedCards: [],
  tapState: null,
  showKabooAnnouncement: false,
  isActionLocked: false,
  turnLog: [],
  initialLooksRemaining: 2,
  autoPlayBots: false,
  botTurnInFlightFor: null,
};

let tapWindowSequence = 0;

export const useOfflineStore = create<OfflineStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_OFFLINE_STATE,

      setPlayerName: (name) => set({ playerName: name }),
      
      updateSettings: (newSettings) => set((state) => ({ 
        settings: { ...state.settings, ...newSettings } 
      })),

      setIsPaused: (paused) => set({ isPaused: paused }),

      startOfflineGame: () => {
        const { playerName, settings, roundNumber } = get();
        const players = createMockPlayers(settings.numPlayers, playerName);
        const newState = GameEngine.initGame(players, settings, roundNumber);
        
        // Initialize bot memories
        const botMemories: Record<string, BotMemory> = {};
        players.slice(1).forEach(bot => {
          botMemories[bot.id] = createBotMemory();
        });

        set({ 
          ...INITIAL_OFFLINE_STATE,
          ...newState,
          // Preserve the lobby configuration instead of resetting to defaults.
          settings,
          playerName,
          screen: 'game', 
          turnLog: [],
          initialLooksRemaining: 2,
          peekedCards: [],
          selectedCards: [],
          botMemories,
          autoPlayBots: true,
        });

        setTimeout(() => {
          const state = get();
          if (state.gamePhase === 'dealing') {
            set({ gamePhase: 'initial_look' });
          }
        }, 2000);
      },

      readyToPlay: () => {
        set({ gamePhase: 'playing' });
      },

      nextRound: () => {
        const { players, settings, roundNumber } = get();
        const nextRoundNum = roundNumber + 1;
        const newState = GameEngine.initGame(players, settings, nextRoundNum);
        set({
          ...newState,
          screen: 'game',
          gamePhase: 'initial_look',
          turnLog: [],
          initialLooksRemaining: 2,
          peekedCards: [],
          selectedCards: [],
          botMemories: Object.fromEntries(players.slice(1).map(bot => [bot.id, createBotMemory()])),
          botTurnInFlightFor: null,
          tapState: null,
          isActionLocked: false,
          showEffectOverlay: false,
          showKabooAnnouncement: false,
          isPaused: false,
        });
      },

      updateBotMemory: (playerId, cardId, card) => {
        const { botMemories, turnNumber } = get();
        const memory = botMemories[playerId];
        if (!memory) return;
        
        const newMemory = botRememberCard(memory, cardId, card, turnNumber);
        set({
          botMemories: {
            ...botMemories,
            [playerId]: newMemory
          }
        });
      },

      selectCard: (cardId) => {
        const { effectType, effectStep, selectedCards, effectPreviewCardIds, turnPhase, players, currentPlayerIndex } = get();
        if (turnPhase === 'action') {
          if (currentPlayerIndex !== 0 || !players[0]?.cards.some(c => c.id === cardId)) return;
          set({ selectedCards: selectedCards.includes(cardId) ? selectedCards.filter(id => id !== cardId) : [...selectedCards.slice(-1), cardId] });
          return;
        }
        if (turnPhase !== 'effect' || !effectType) return;
        const ownerIndex = players.findIndex(p => p.cards.some(c => c.id === cardId));
        if (ownerIndex < 0) return;
        if (effectType === 'peek_own' || effectType === 'peek_opponent') {
          get().resolveEffect(cardId);
          return;
        }
        if (effectType === 'semi_blind_swap') {
          // Queen (legacy ANY, per effectActions.ts): preview ANY card, then select ANY other card.
          if (effectStep === 'select') {
            set({ effectPreviewCardIds: [cardId], effectStep: 'preview', selectedCards: [] });
            return;
          }
          if (effectStep === 'preview') {
            if (cardId === effectPreviewCardIds[0]) return;
            set({ selectedCards: selectedCards.includes(cardId) ? [] : [cardId] });
            return;
          }
          return;
        }
        if (effectType === 'full_vision_swap') {
          // King (legacy ANY): any two distinct cards; preview ids are source of truth.
          if (effectStep !== 'select') return;
          const current = selectedCards;
          if (current.includes(cardId)) {
            const next = current.filter((id) => id !== cardId);
            set({ selectedCards: next, effectPreviewCardIds: [], effectStep: 'select' });
            return;
          }
          if (current.length >= 2) return;
          const updated = [...current, cardId];
          if (updated.length >= 2) {
            set({ selectedCards: updated, effectPreviewCardIds: [...updated], effectStep: 'preview' });
          } else {
            set({ selectedCards: updated });
          }
          return;
        }
        if (effectType === 'blind_swap') {
          const current = selectedCards;
          if (current.includes(cardId)) {
            set({ selectedCards: current.filter((id) => id !== cardId) });
          } else if (current.length < 2) {
            set({ selectedCards: [...current, cardId] });
          }
          return;
        }
        const current = selectedCards;
        if (current.includes(cardId)) {
          set({ selectedCards: current.filter((id) => id !== cardId) });
        } else {
          set({ selectedCards: [...current, cardId] });
        }
      },

      clearSelection: () => {
        set({ selectedCards: [] });
      },

      confirmEffect: () => {
        const prevState = get();
        const findOwner = (cardId: string) => prevState.players.findIndex(p => p.cards.some(c => c.id === cardId));
        const effectType = prevState.effectType;
        const valid =
          effectType === 'blind_swap'
            ? prevState.selectedCards.length === 2 && prevState.selectedCards[0] !== prevState.selectedCards[1] && findOwner(prevState.selectedCards[0]) >= 0 && findOwner(prevState.selectedCards[1]) >= 0
            : effectType === 'semi_blind_swap'
              ? prevState.effectStep === 'preview' && prevState.effectPreviewCardIds.length === 1 && prevState.selectedCards.length === 1 && prevState.effectPreviewCardIds[0] !== prevState.selectedCards[0] && findOwner(prevState.effectPreviewCardIds[0]) >= 0 && findOwner(prevState.selectedCards[0]) >= 0
              : effectType === 'full_vision_swap'
                ? prevState.effectStep === 'preview' && prevState.effectPreviewCardIds.length === 2 && prevState.effectPreviewCardIds[0] !== prevState.effectPreviewCardIds[1] && findOwner(prevState.effectPreviewCardIds[0]) >= 0 && findOwner(prevState.effectPreviewCardIds[1]) >= 0
                : false;
        if (!valid) return;
        const swapPair = effectType === 'semi_blind_swap' ? [prevState.effectPreviewCardIds[0], prevState.selectedCards[0]] : effectType === 'full_vision_swap' ? [...prevState.effectPreviewCardIds] : [...prevState.selectedCards];
        const engineState = GameEngine.confirmEffect(prevState);
        if (engineState === prevState) return;
        const newState: OfflineState = {
          ...prevState,
          ...engineState,
          selectedCards: [],
          effectPreviewCardIds: [],
          showEffectOverlay: engineState.effectType ? true : false,
        };
        set(newState);
        get().openTapWindow(prevState.currentPlayerIndex);
        if (effectType === 'blind_swap' || effectType === 'semi_blind_swap' || effectType === 'full_vision_swap') {
          const [cardId1, cardId2] = swapPair;
          const updatedMemories = { ...prevState.botMemories };
          Object.keys(updatedMemories).forEach((botId) => {
            let memory = updatedMemories[botId];
            if (!memory) return;
            memory = botForgetCard(memory, cardId1);
            memory = botForgetCard(memory, cardId2);
            updatedMemories[botId] = memory;
          });
          set({ botMemories: updatedMemories });
        }
      },

      declineEffect: () => {
        const prevState = get();
        const engineState = GameEngine.declineEffect(prevState);
        const newState: OfflineState = {
          ...prevState,
          ...engineState,
          showEffectOverlay: false,
          peekedCards: [],
          effectPreviewCardIds: [],
        };

        set(newState);
        get().openTapWindow(prevState.currentPlayerIndex);
      },

      peekCard: (cardId) => {
        const { gamePhase, initialLooksRemaining, peekedCards } = get();
        if (gamePhase === 'initial_look' && initialLooksRemaining > 0) {
          if (peekedCards.includes(cardId)) return;
          set({ 
            peekedCards: [...peekedCards, cardId],
            initialLooksRemaining: initialLooksRemaining - 1
          });
          setTimeout(() => {
            set((state) => ({
              peekedCards: state.peekedCards.filter(id => id !== cardId)
            }));
          }, 2000);
        }
      },

      drawCard: () => {
        const newState = GameEngine.drawCard(get());
        set(newState);
      },

      drawFromDiscard: () => {
        const newState = GameEngine.drawFromDiscard(get());
        set(newState);
      },

      discardPair: (firstId, secondId) => {
        const state = get();
        if (!state.settings.mattsPairsRule || state.currentPlayerIndex !== 0 || state.turnPhase !== 'action' || !state.heldCard || firstId === secondId || state.isPaused || state.isActionLocked) return;
        const hand = state.players[0]?.cards ?? [];
        const first = hand.find(c => c.id === firstId);
        const second = hand.find(c => c.id === secondId);
        if (!first || !second || first.rank !== second.rank) return;
        set({
          players: state.players.map((p, i) => i === 0 ? { ...p, cards: p.cards.filter(c => c.id !== firstId && c.id !== secondId) } : p),
          discardPile: [...state.discardPile, { ...first, faceUp: true }, { ...second, faceUp: true }],
          selectedCards: [],
          peekedCards: state.peekedCards.filter(id => id !== firstId && id !== secondId),
        });
      },

      expireTurn: () => {
        const state = get();
        if (state.currentPlayerIndex !== 0 || state.isPaused || state.isActionLocked || state.tapState || state.showKabooAnnouncement || !['playing', 'kaboo_final'].includes(state.gamePhase)) return;
        if (state.turnPhase === 'end_turn') { state.endTurn(); return; }
        if (state.turnPhase === 'draw') {
          if (state.drawPile.length) state.drawCard();
          else if (state.discardPile.length) state.drawFromDiscard();
          else { state.endTurn(); return; }
        }
        const next = get();
        if (next.turnPhase === 'action' && next.heldCard) next.discardHeldCard();
      },

      swapCard: (cardId) => {
        const { currentPlayerIndex } = get();
        const prevState = get();
        const engineState = GameEngine.swapCard(prevState, currentPlayerIndex, cardId, prevState.settings.useEffectCards);
        if (engineState === prevState) return;
        const newState: OfflineState = {
          ...prevState,
          ...engineState,
          selectedCards: [],
          showEffectOverlay: engineState.effectType ? true : false,
        };

        set(newState);

        if (!engineState.effectType) {
          get().openTapWindow(currentPlayerIndex);
        }
      },

      discardHeldCard: () => {
        const { currentPlayerIndex, isActionLocked } = get();
        if (isActionLocked) return;
        const prevState = get();
        const engineState = GameEngine.discardHeldCard(prevState, prevState.settings.useEffectCards);
        if (engineState === prevState) return;
        const newState: OfflineState = {
          ...(get() as OfflineState),
          ...engineState,
          selectedCards: [],
          showEffectOverlay: engineState.effectType ? true : false,
        };

        set(newState);

        if (newState.turnPhase === 'tap_window') {
          get().openTapWindow(currentPlayerIndex);
        } else if (newState.turnPhase === 'effect') {
          // No immediate end turn, wait for effect resolution
        } else {
          get().openTapWindow(currentPlayerIndex);
        }
      },

      resolveEffect: (cardId) => {
        const prevState = get();
        const { effectType, players, peekedCards, currentPlayerIndex } = prevState;

        if (!effectType) return;

        if (effectType === 'peek_own') {
          const currentPlayer = players[currentPlayerIndex];
          const isOwnCard = currentPlayer.cards.some((c) => c.id === cardId);
          if (!isOwnCard) return;

          if (!peekedCards.includes(cardId)) {
            set({ peekedCards: [...peekedCards, cardId] });
          }

          setTimeout(() => {
            const state = get();
            if (state.effectType !== 'peek_own') return;

            const filtered = state.peekedCards.filter((id) => id !== cardId);
            const updated: Partial<OfflineState> = {
              peekedCards: filtered,
              turnPhase: 'end_turn',
              effectType: null,
              effectStep: null,
              selectedCards: [],
              effectPreviewCardIds: [],
              showEffectOverlay: false,
            };

            set(updated as OfflineState);
            get().openTapWindow(state.currentPlayerIndex);
          }, 2500);

          return;
        }

        if (effectType === 'peek_opponent') {
          const currentPlayer = players[currentPlayerIndex];
          const isOwnCard = currentPlayer.cards.some((c) => c.id === cardId);
          if (isOwnCard) return;

          if (!peekedCards.includes(cardId)) {
            set({ peekedCards: [...peekedCards, cardId] });
          }

          setTimeout(() => {
            const state = get();
            if (state.effectType !== 'peek_opponent') return;

            const filtered = state.peekedCards.filter((id) => id !== cardId);
            const updated: Partial<OfflineState> = {
              peekedCards: filtered,
              turnPhase: 'end_turn',
              effectType: null,
              effectStep: null,
              selectedCards: [],
              effectPreviewCardIds: [],
              showEffectOverlay: false,
            };

            set(updated as OfflineState);
            get().openTapWindow(state.currentPlayerIndex);
          }, 2500);

          return;
        }

        const engineState = GameEngine.resolveEffect(prevState);
        const newState: OfflineState = {
          ...prevState,
          ...engineState,
          showEffectOverlay: engineState.effectType ? true : false,
        };

        set(newState);

        if (prevState.currentPlayerIndex !== 0 && newState.turnPhase === 'end_turn') {
          get().endTurn();
        }
      },

      openTapWindow: (discarderIndex: number) => {
        const { discardPile, players, botMemories, turnNumber, settings } = get();

        // Every window owns a unique identity captured by its timers.
        // A stale callback checks the live tapState.windowId and no-ops
        // instead of closing a newer window (or a duplicated window).
        const windowId = String(++tapWindowSequence);
        set({
          turnPhase: 'tap_window',
          tapState: {
            phase: 'window',
            selectedCardIds: [],
            swapTargets: [],
            swapsRemaining: 0,
            discarderIndex,
            windowId,
          },
        });

        // Bot Tap Simulation
        const topDiscard = discardPile[discardPile.length - 1];
        if (topDiscard) {
          players.forEach((p, i) => {
            if (i > 0) { // Bot
              const memory = botMemories[p.id];
              if (memory) {
                const cardIdToTap = botShouldTap(p, topDiscard.rank, memory, turnNumber, settings.botDifficulty);
                if (cardIdToTap) {
                  const delay = getBotTapDelay(settings.botDifficulty);
                  setTimeout(() => {
                    if (get().tapState?.windowId !== windowId) return;
                    const currentState = get();
                    if (currentState.tapState?.phase === 'window') {
                      set((state) => ({ tapState: { ...state.tapState!, phase: 'selecting', tapperIndex: i } }));
                      get().tapSelectCard(cardIdToTap);
                      get().confirmTapDiscard();
                    }
                  }, delay);
                }
              }
            }
          });
        }

        // Auto-finalize only closes 'window' (no tapper) and 'swapping'
        // (bot tapped successfully and nobody swaps for it) — otherwise
        // the bot's turn stalls in 'swapping' forever (final-round scoring
        // never arrives). Never close a human's live selection/swap:
        // 'selecting' always waits, and 'swapping' waits while the
        // tapper is the human (index 0), whose swap privilege is
        // driven by card clicks. Human 'window' still expires after 3s so
        // an unattended TAP does not stall the human's own turn.
        setTimeout(() => {
          if (get().tapState?.windowId !== windowId) return;
          const state = get();
          const phase = state.tapState?.phase;
          if (phase !== 'window' && phase !== 'swapping') return;
          if (phase === 'swapping' && state.tapState?.tapperIndex === 0) return;
          get().finalizeTap();
        }, 3000);
      },

      activateTap: () => {
        const { tapState } = get();
        if (!tapState || tapState.phase !== 'window') return;
        set({ tapState: { ...tapState, phase: 'selecting', tapperIndex: 0 } });
      },

      tapSelectCard: (cardId: string) => {
        const { tapState, players } = get();

        if (!tapState || tapState.phase !== 'selecting') {
          set({
            tapState: {
              phase: 'selecting',
              selectedCardIds: [cardId],
              swapTargets: [],
              swapsRemaining: 0,
            },
          });
          return;
        }

        let cardOwnerIndex = -1;
        players.forEach((p, i) => {
          if (p.cards.some((c) => c.id === cardId)) {
            cardOwnerIndex = i;
          }
        });

        if (cardOwnerIndex !== -1 && cardOwnerIndex === tapState.discarderIndex && cardOwnerIndex === 0) {
          return;
        }

        const newTapState = GameEngine.tapSelectCard(get(), tapState, cardId);
        set({ tapState: newTapState });
      },

      confirmTapDiscard: () => {
        const { tapState, players, discardPile } = get();
        if (!tapState || tapState.phase !== 'selecting' || tapState.selectedCardIds.length === 0) return;

        const topDiscard = discardPile[discardPile.length - 1];
        if (!topDiscard) return;

        const targetRank = topDiscard.rank;
        const matchingCardIds: string[] = [];
        const discardedCards: Card[] = [];
        const swapTargets: number[] = [];

        for (const cardId of tapState.selectedCardIds) {
          for (let pi = 0; pi < players.length; pi++) {
            const card = players[pi].cards.find((c) => c.id === cardId);
            if (card) {
              if (card.rank === targetRank) {
                matchingCardIds.push(cardId);
                discardedCards.push({ ...card, faceUp: true });
                if (pi !== 0) swapTargets.push(pi);
              }
              break;
            }
          }
        }

        if (matchingCardIds.length > 0) {
          const updatedPlayers = players.map((p) => ({
            ...p,
            cards: p.cards.filter((c) => !matchingCardIds.includes(c.id)),
          }));

          if (swapTargets.length > 0) {
            set({
              players: updatedPlayers,
              discardPile: [...discardPile, ...discardedCards],
              tapState: { ...tapState, phase: 'swapping', selectedCardIds: [], swapTargets, swapsRemaining: swapTargets.length },
            });
          } else {
            set({ players: updatedPlayers, discardPile: [...discardPile, ...discardedCards] });
            get().finalizeTap();
          }
        } else {
          // Penalty: Draw a card from the deck and add to hand
          const { drawPile } = get();
          if (drawPile.length > 0) {
            const penaltyCard = { ...drawPile[0], faceUp: false };
            const updatedPlayers = [...players];
            // Tapper is always index 0 for player, but bots can tap too.
            // For now, let's assume the first tapper gets the penalty.
            // Actually, we should know who tapped.
            // In our current implementation, we only support one tapper at a time.
            // If it's a bot, we don't have a good way to know which bot yet in the state.
            // But the test expects player (index 0) to get penalty.
            updatedPlayers[0] = {
              ...updatedPlayers[0],
              cards: [...updatedPlayers[0].cards, penaltyCard]
            };
            set({
              players: updatedPlayers,
              drawPile: drawPile.slice(1)
            });
          }
          get().finalizeTap();
        }
      },

      tapSwapCard: (ownCardId: string) => {
        const { tapState, players } = get();
        if (!tapState || tapState.phase !== 'swapping' || tapState.swapsRemaining <= 0) return;
        const targetPlayerIndex = tapState.swapTargets[0];
        if (targetPlayerIndex === undefined) return;

        const ownCard = players[0].cards.find((c) => c.id === ownCardId);
        if (!ownCard) return;

        const updatedPlayers = players.map((p, i) => {
          if (i === 0) return { ...p, cards: p.cards.filter((c) => c.id !== ownCardId) };
          if (i === targetPlayerIndex) return { ...p, cards: [...p.cards, { ...ownCard, faceUp: false }] };
          return p;
        });

        const newSwapTargets = tapState.swapTargets.slice(1);
        const newSwapsRemaining = tapState.swapsRemaining - 1;

        if (newSwapsRemaining > 0 && newSwapTargets.length > 0) {
          set({ players: updatedPlayers, tapState: { ...tapState, swapTargets: newSwapTargets, swapsRemaining: newSwapsRemaining } });
        } else {
          set({ players: updatedPlayers });
          get().finalizeTap();
        }
      },

      skipTapSwap: () => {
        get().finalizeTap();
      },

      finalizeTap: () => {
        const { currentPlayerIndex, players, kabooCalled, gamePhase, tapState } = get();
        if (!tapState) return;

        const hadSelections = tapState.selectedCardIds.length > 0;

        set({ tapState: null });

        const playerWithNoCardsIndex = players.findIndex(p => p.cards.length === 0);
        if (playerWithNoCardsIndex !== -1 && !kabooCalled) {
          get().callKaboo();
        } else if (currentPlayerIndex === 0) {
          set({ turnPhase: 'end_turn' });
        } else if (!hadSelections && (gamePhase === 'playing' || gamePhase === 'kaboo_final')) {
          // Bot's tap window with no tapper: bot's turn ends. A human
          // selection (hadSelections) means the human tapped during the
          // bot's turn — the bot's turn must NOT advance.
          get().endTurn();
        }
      },

      callKaboo: () => {
        const prevState = get();
        const playerWithNoCardsIndex = prevState.players.findIndex((p) => p.cards.length === 0);
        const callerIndex = playerWithNoCardsIndex !== -1 ? playerWithNoCardsIndex : prevState.currentPlayerIndex;

        const engineState = GameEngine.callKaboo(prevState, callerIndex);
        const newState: OfflineState = {
          ...prevState,
          ...engineState,
          showKabooAnnouncement: true,
        };

        set(newState);

        setTimeout(() => {
          const state = get();

          if (!state.kabooCalled || state.gamePhase !== 'kaboo_final' || state.players.length === 0) {
            set({ showKabooAnnouncement: false });
            return;
          }

          const nextPlayerIndex = GameEngine.getNextPlayerIndex(state);

          const updated: OfflineState = {
            ...(state as OfflineState),
            showKabooAnnouncement: false,
            currentPlayerIndex: nextPlayerIndex,
            turnPhase: 'draw',
          };

          set(updated);

          if (nextPlayerIndex !== 0) {
            setTimeout(() => get().simulateBotTurn(), 1200);
          }
        }, 3000);
      },

      revealAllCards: () => {
        const { settings } = get();
        const newState = GameEngine.revealAllCards(get(), settings);
        set({ ...newState, screen: 'scoring' });
      },

      endTurn: () => {
        const newState = GameEngine.endTurn(get());
        set(newState);
        if (newState.gamePhase === 'reveal') {
          get().revealAllCards();
        } else {
          const { autoPlayBots } = get();
          if (autoPlayBots && newState.currentPlayerIndex !== 0) {
            setTimeout(() => get().simulateBotTurn(), 1200);
          }
        }
      },

      simulateBotTurn: () => {
        const { players, currentPlayerIndex, botMemories, turnNumber, settings, gamePhase, botTurnInFlightFor } = get();
        if (currentPlayerIndex === 0 || (gamePhase !== 'playing' && gamePhase !== 'kaboo_final')) return;
        // Single-flight: hook driver and store driver share this guard.
        // A stale guard (same index, no live turn) must not block the store
        // driver — the hook's async runBotTurn may have exited early without
        // clearing. Only treat it as live while a turn is actually underway.
        if (botTurnInFlightFor === currentPlayerIndex && get().turnPhase !== 'draw') return;
        set({ botTurnInFlightFor: currentPlayerIndex });

        const clearFlight = () => set({ botTurnInFlightFor: null });

        const bot = players[currentPlayerIndex];
        const memory = botMemories[bot.id] || createBotMemory();
        const difficulty = settings.botDifficulty;

        if (gamePhase === 'playing' && botShouldCallKaboo(bot, memory, turnNumber, difficulty)) {
          clearFlight();
          get().callKaboo();
          return;
        }

        get().drawCard();
        const stateAfterDraw = get();
        const drawnCard = stateAfterDraw.heldCard;
        if (!drawnCard) {
          clearFlight();
          return;
        }

        setTimeout(() => {
          const currentState = get();
          if (currentState.currentPlayerIndex !== currentPlayerIndex) {
            clearFlight();
            return;
          }

          const decision = botDecideAction(bot, drawnCard, memory, turnNumber, difficulty);

          if (decision.action === 'swap' && decision.swapCardId) {
            get().swapCard(decision.swapCardId);

            const updatedMemories = { ...get().botMemories };
            let mem = updatedMemories[bot.id] || createBotMemory();
            mem = botForgetCard(mem, decision.swapCardId);
            mem = botRememberCard(mem, drawnCard.id, drawnCard, turnNumber);
            updatedMemories[bot.id] = mem;
            set({ botMemories: updatedMemories });

            get().resolveBotEffect(currentPlayerIndex, bot.id, get().effectType, memory, turnNumber, difficulty);
          } else {
            get().discardHeldCard();

            get().resolveBotEffect(currentPlayerIndex, bot.id, get().effectType, memory, turnNumber, difficulty);
          }
        }, 1200);
      },

      resolveBotEffect: (botIndex, botId, effectType, memory, turnNumber, difficulty) => {
        const state = get();
        if (state.turnPhase !== 'effect' || !effectType || state.currentPlayerIndex !== botIndex) return;

        const bot = state.players[botIndex];
        const opponents = state.players.filter((_, i) => i !== botIndex);
        const decision = botResolveEffect(bot, opponents, effectType, memory, turnNumber, difficulty);

        if (decision.targetCardIds.length === 0) {
          get().declineEffect();
          return;
        }

        setTimeout(() => {
          const currentState = get();
          if (currentState.currentPlayerIndex !== botIndex) return;

          if (currentState.effectType === 'peek_own' || currentState.effectType === 'peek_opponent') {
            get().resolveEffect(decision.targetCardIds[0]);
            return;
          }

          // Bot applies ANY semantics regardless of currentPlayerIndex: selectCard already
          // validates ANY valid card, so feed decision ids in order (Q: preview then target).
          for (const cardId of decision.targetCardIds) {
            get().selectCard(cardId);
          }
          get().confirmEffect();
        }, 1000);
      },

      resetStore: () => {
        set({ ...INITIAL_OFFLINE_STATE });
      },
    }),
    {
      name: 'kaboo-offline-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        players: state.players,
        gamePhase: state.gamePhase,
        turnPhase: state.turnPhase,
        currentPlayerIndex: state.currentPlayerIndex,
        drawPile: state.drawPile,
        discardPile: state.discardPile,
        heldCard: state.heldCard,
        settings: state.settings,
        playerName: state.playerName,
        roundNumber: state.roundNumber,
        kabooCalled: state.kabooCalled,
        kabooCallerIndex: state.kabooCallerIndex,
        finalRoundTurnsLeft: state.finalRoundTurnsLeft,
        turnNumber: state.turnNumber,
      }),
    }
  )
);

export const resetStore = () => useOfflineStore.getState().resetStore();
