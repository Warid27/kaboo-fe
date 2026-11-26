import { create } from 'zustand';
import {
  Card, Player, GameSettings, GamePhase, TurnPhase,
  EffectType, TurnLogEntry, Screen, GameState, RemotePlayer,
  AVATAR_COLORS
} from '@/types/game';
import { gameApi, GameActionPayload } from '@/services/gameApi';
import { kabooSocket, WSMessage, KabooSocketState } from '@/services/kabooSocket';
import { toast } from '@/components/ui/use-toast';

interface OnlineStore {
  // Navigation & Connection
  screen: Screen;
  gameId: string;
  roomCode: string;
  myPlayerId: string;
  connectionState: KabooSocketState;

  // Game State
  players: Player[];
  settings: GameSettings;
  gamePhase: GamePhase;
  turnPhase: TurnPhase;
  currentPlayerIndex: number;
  drawPile: Card[];
  discardPile: Card[];
  heldCard: Card | null;
  kabooCalled: boolean;
  kabooCallerIndex: number | null;
  finalRoundTurnsLeft: number;

  // UI state
  showKabooAnnouncement: boolean;
  isActionLocked: boolean;
  turnLog: TurnLogEntry[];
  effectType: EffectType | null;
  effectStep: 'select' | 'preview' | null;
  showEffectOverlay: boolean;

  // Actions
  setMyPlayerId: (id: string) => void;
  syncFromRemote: (state: GameState) => void;
  refreshLobby: () => Promise<void>;
  createGame: (playerName: string) => Promise<boolean>;
  joinGame: (roomCode: string, playerName: string) => Promise<boolean>;
  playMove: (action: GameActionPayload) => Promise<void>;
  leaveGame: () => Promise<void>;
  endGame: () => Promise<void>;
  toggleReady: () => Promise<void>;
  kickPlayer: (playerId: string) => Promise<void>;
  resetStore: () => void;
  updateSettings: (partial: Partial<GameSettings>) => Promise<void>;
  startGame: () => Promise<void>;
}

const INITIAL_ONLINE_STATE = {
  gameId: '',
  roomCode: '',
  players: [],
  settings: {
    turnTimer: '30',
    mattsPairsRule: false,
    useEffectCards: true,
    numPlayers: 4,
    botDifficulty: 'medium',
    targetScore: '100',
  } as GameSettings,
  gamePhase: 'waiting' as GamePhase,
  turnPhase: 'draw' as TurnPhase,
  currentPlayerIndex: 0,
  drawPile: [],
  discardPile: [],
  heldCard: null,
  kabooCalled: false,
  kabooCallerIndex: null,
  finalRoundTurnsLeft: 0,
  showKabooAnnouncement: false,
  isActionLocked: false,
  turnLog: [],
  effectType: null as EffectType | null,
  effectStep: null as 'select' | 'preview' | null,
  showEffectOverlay: false,
};

function actionToWSMsg(action: GameActionPayload): WSMessage {
  switch (action.type) {
    case 'INITIAL_PEEK': return { t: 'initial-peek', cardIndex: action.cardIndex! };
    case 'READY_TO_PLAY': return { t: 'ready' };
    case 'DRAW_FROM_DECK': return { t: 'draw-deck' };
    case 'DRAW_FROM_DISCARD': return { t: 'draw-discard' };
    case 'DISCARD_DRAWN': return { t: 'discard' };
    case 'SWAP_WITH_OWN': return { t: 'swap', cardIndex: action.cardIndex ?? action.ownCardIndex! };
    case 'CALL_KABOO': return { t: 'call-kaboo' };
    case 'SNAP': return { t: 'snap', cardIndex: action.cardIndex! };
    case 'PEEK_OWN': return { t: 'peek-own', cardIndex: action.cardIndex! };
    case 'SPY_OPPONENT': return { t: 'spy-opponent', targetPlayerId: action.targetPlayerId!, cardIndex: action.cardIndex! };
    case 'SWAP_ANY': return { t: 'swap-any', card1: action.card1!, card2: action.card2! };
    default: throw new Error(`Unknown action type: ${(action as { type: string }).type}`);
  }
}

export const useOnlineStore = create<OnlineStore>((set, get) => {
  /**
   * Socket listeners are module singletons — re-registering on every
   * create/join used to stack duplicate handlers forever. We tear down the
   * previous registration before installing a fresh one.
   */
  let unsubscribers: Array<() => void> = [];

  const wireSocket = () => {
    unsubscribers.forEach((unsub) => unsub());
    unsubscribers = [
      kabooSocket.on('state', (state) => get().syncFromRemote(state)),
      kabooSocket.on('connected', () => {
        // DO broadcasts state only on action — fetch once on connect so a
        // fresh joiner sees the current game without sending an action.
        const { roomCode } = get();
        if (!roomCode) return;
        void gameApi.getRoomState(roomCode)
          .then((state) => {
            if (state && state.roomCode.toUpperCase() === roomCode.toUpperCase()) {
              get().syncFromRemote(state);
            }
          })
          .catch(() => {
            // Transient / not-yet-initialized — next WS broadcast resyncs.
          });
      }),
      kabooSocket.on('disconnected', () => set({ connectionState: 'disconnected' })),
      kabooSocket.on('lost', () => {
        set({ connectionState: 'lost' });
        toast({ title: 'Connection lost', description: 'Could not reach the server.', variant: 'destructive' });
      }),
      kabooSocket.on('kicked', (payload) => {
        toast({
          title: payload?.reason === 'Left' ? 'Left the game' : 'Kicked from game',
          description: payload?.reason === 'Left' ? 'You have left the room' : 'You have been removed',
          variant: 'destructive',
        });
        get().resetStore();
      }),
      kabooSocket.on('error', (payload) => {
        toast({ title: 'Server error', description: payload.message, variant: 'destructive' });
      }),
    ];
  };

  return {
    ...INITIAL_ONLINE_STATE,
    screen: 'home',
    myPlayerId: '',
    connectionState: 'disconnected',

    setMyPlayerId: (id) => set({ myPlayerId: id }),

    syncFromRemote: (remoteState: GameState) => {
      const { myPlayerId } = get();
      const rawOrder = remoteState.playerOrder || [];

      if (myPlayerId && !rawOrder.includes(myPlayerId)) {
        kabooSocket.disconnect();
        set({ ...INITIAL_ONLINE_STATE, screen: 'home' });
        return;
      }

      let rotatedOrder = [...rawOrder];
      const myIndex = rawOrder.indexOf(myPlayerId);
      if (myIndex > -1) {
        rotatedOrder = [...rawOrder.slice(myIndex), ...rawOrder.slice(0, myIndex)];
      }

      const previousPlayers = get().players;
      const players: Player[] = rotatedOrder.map((pid) => {
        const p = remoteState.players[pid] as RemotePlayer;
        const originalIndex = rawOrder.indexOf(pid);
        const known = previousPlayers.find((prev) => prev.id === pid);
        return {
          id: pid,
          name: p?.name || known?.name || `Player ${originalIndex + 1}`,
          avatarColor: AVATAR_COLORS[originalIndex % AVATAR_COLORS.length],
          cards: p?.cards || [],
          isHost: originalIndex === 0,
          isReady: p?.isReady || false,
          score: p?.score || 0,
          totalScore: p?.score || 0,
        };
      });

      // Map Phases
      let gamePhase: GamePhase = 'waiting';
      const remotePhase = remoteState.phase?.toLowerCase();
      if (remotePhase === 'playing') gamePhase = 'playing';
      if (remotePhase === 'dealing' || remotePhase === 'peeking' || remotePhase === 'initial_look') gamePhase = 'initial_look';
      if (remotePhase === 'scoring' || remotePhase === 'finished') gamePhase = 'reveal';
      if (remotePhase === 'lobby') gamePhase = 'waiting';

      // Map Turn Phase
      let turnPhase: TurnPhase = 'draw';
      if (remoteState.turnPhase === 'action') turnPhase = 'action';
      if (remoteState.turnPhase === 'effect') turnPhase = 'effect';
      // Backend 'discard' (BETWEEN action and effect) is the end-of-turn
      // beat; FE has no such phase — map to 'draw' for the next turn.
      if (remoteState.turnPhase === 'discard') turnPhase = 'draw';

      // Map Effects
      let effectType: EffectType | null = null;
      let showEffectOverlay = false;
      let effectStep: 'select' | 'preview' | null = null;

      if (turnPhase === 'effect' && remoteState.pendingEffect) {
        const remoteType = remoteState.pendingEffect.type;
        if (remoteType === 'PEEK_OWN') effectType = 'peek_own';
        else if (remoteType === 'PEEK_OTHER') effectType = 'peek_opponent';
        else if (remoteType === 'SWAP_EITHER') {
          effectType = 'blind_swap';
          effectStep = 'select';
        }
        else if (remoteType === 'LOOK_AND_SWAP') {
          effectType = 'semi_blind_swap';
          effectStep = 'select';
        }
        else if (remoteType === 'FULL_VISION_SWAP') {
          effectType = 'full_vision_swap';
          effectStep = 'select';
        }
        showEffectOverlay = true;
      }

      // Determine correct screen
      let screen: Screen = 'lobby';
      if (gamePhase === 'waiting' || remotePhase === 'lobby') {
        screen = 'lobby';
      } else if (gamePhase === 'reveal' || remotePhase === 'scoring' || remotePhase === 'finished') {
        screen = 'scoring';
      } else {
        screen = 'game';
      }

      set({
        roomCode: remoteState.roomCode,
        players,
        settings: remoteState.settings || get().settings,
        currentPlayerIndex: rotatedOrder.indexOf(remoteState.currentTurnUserId),
        gamePhase,
        turnPhase,
        drawPile: remoteState.deck || [],
        discardPile: remoteState.discardPile || [],
        heldCard: remoteState.drawnCard || null,
        kabooCalled: !!remoteState.kabooCallerId,
        kabooCallerIndex: remoteState.kabooCallerId ? rotatedOrder.indexOf(remoteState.kabooCallerId) : null,
        finalRoundTurnsLeft: remoteState.turnsLeftAfterKaboo ?? 0,
        effectType,
        effectStep,
        showEffectOverlay,
        screen
      });
    },

    /**
     * Lobby polling — before the DO game initializes there are no WS state
     * pushes, so join/ready visibility comes from the room list.
     */
    refreshLobby: async () => {
      const { roomCode, myPlayerId, players } = get();
      if (!roomCode) return;
      try {
        const rooms = await gameApi.listRooms();
        const room = rooms.find((r) => r.code.toUpperCase() === roomCode.toUpperCase());
        if (!room) return; // keep current view; start will surface errors

        const mapped: Player[] = room.players.map((pid, index) => {
          const known = players.find((p) => p.id === pid);
          return {
            id: pid,
            name: known?.name ?? (pid === myPlayerId ? 'You' : `Player ${index + 1}`),
            avatarColor: AVATAR_COLORS[index % AVATAR_COLORS.length],
            cards: [],
            isHost: pid === room.host,
            isReady: pid === room.host ? true : room.ready.includes(pid),
            score: 0,
            totalScore: 0,
          };
        });

        // Only overwrite while still waiting — a racing WS sync owns in-game state.
        if (get().gamePhase === 'waiting') {
          set({ players: mapped });
        }
      } catch {
        // Transient poll failure — next tick retries.
      }
    },

    createGame: async (playerName) => {
      if (!playerName?.trim()) return false;
      try {
        const me = await gameApi.getMe();
        if (me) set({ myPlayerId: me.userId });

        const room = await gameApi.createRoom();

        wireSocket();
        kabooSocket.connect(room.code);

        set({ roomCode: room.code, screen: 'lobby' });
        void get().refreshLobby();
        return true;
      } catch (createError) {
        toast({
          title: 'Failed to create game',
          description: createError instanceof Error ? createError.message : 'Please try again.',
          variant: 'destructive',
        });
        return false;
      }
    },

    joinGame: async (roomCode, playerName) => {
      if (!playerName?.trim()) return false;
      try {
        const me = await gameApi.getMe();
        if (me) set({ myPlayerId: me.userId });

        await gameApi.joinRoom(roomCode);

        wireSocket();
        kabooSocket.connect(roomCode);

        set({ roomCode, screen: 'lobby' });
        void get().refreshLobby();
        return true;
      } catch (joinError) {
        toast({
          title: 'Failed to join game',
          description: joinError instanceof Error ? joinError.message : 'Please try again.',
          variant: 'destructive',
        });
        return false;
      }
    },

    playMove: async (action) => {
      const { roomCode } = get();
      if (!roomCode) return;
      set({ isActionLocked: true });
      try {
        const delivered = kabooSocket.send(actionToWSMsg(action));
        if (!delivered) {
          toast({
            title: 'Not connected',
            description: 'Your move was not sent — reconnecting…',
            variant: 'destructive',
          });
        }
      } catch (error) {
        toast({
          title: 'Move failed',
          description: error instanceof Error ? error.message : 'Please try again.',
          variant: 'destructive',
        });
      } finally {
        set({ isActionLocked: false });
      }
    },

    updateSettings: async (partial) => {
      const { settings } = get();
      const nextSettings = { ...settings, ...partial };
      set({ settings: nextSettings });
    },

    startGame: async () => {
      const { roomCode } = get();
      if (!roomCode) return;
      try {
        await gameApi.startRoom(roomCode);
        set({ screen: 'game' });
      } catch (error) {
        toast({
          title: 'Failed to start game',
          description: error instanceof Error ? error.message : undefined,
          variant: 'destructive',
        });
      }
    },

    toggleReady: async () => {
      const { roomCode, players, myPlayerId } = get();
      if (!roomCode) return;
      const me = players.find(p => p.id === myPlayerId);
      if (!me) return;
      try {
        await gameApi.readyRoom(roomCode);
        void get().refreshLobby();
      } catch {
        toast({ title: 'Failed to toggle ready state', variant: 'destructive' });
      }
    },

    kickPlayer: async (playerId) => {
      const { roomCode } = get();
      if (!roomCode) return;
      try {
        await gameApi.kickPlayer(roomCode, playerId);
        void get().refreshLobby();
      } catch {
        toast({ title: 'Failed to kick player', variant: 'destructive' });
      }
    },

    endGame: async () => {
      const { roomCode } = get();
      if (!roomCode) return;
      try {
        await gameApi.leaveRoom(roomCode);
      } catch {
        toast({ title: 'Failed to end game', variant: 'destructive' });
      } finally {
        kabooSocket.disconnect();
        set({ ...INITIAL_ONLINE_STATE, screen: 'home' });
      }
    },

    leaveGame: async () => {
      const { roomCode } = get();
      try {
        if (roomCode) await gameApi.leaveRoom(roomCode);
      } catch {
        // Leaving must never strand the user in a dead session.
      } finally {
        kabooSocket.disconnect();
        set({ ...INITIAL_ONLINE_STATE, screen: 'home' });
      }
    },

    resetStore: () => {
      kabooSocket.disconnect();
      set({ ...INITIAL_ONLINE_STATE, screen: 'home' });
    },
  };
});
