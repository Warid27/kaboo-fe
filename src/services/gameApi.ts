import type { GameSettings, GameState } from '@/types/game';

export type ApiActionType =
  | 'READY_TO_PLAY'
  | 'INITIAL_PEEK'
  | 'DRAW_FROM_DECK'
  | 'DRAW_FROM_DISCARD'
  | 'DISCARD_DRAWN'
  | 'SWAP_WITH_OWN'
  | 'CALL_KABOO'
  | 'SNAP'
  | 'PEEK_OWN'
  | 'SPY_OPPONENT'
  | 'SWAP_ANY';

export interface GameActionPayload {
  type: ApiActionType;
  cardIndex?: number;
  targetPlayerId?: string;
  ownCardIndex?: number;
  card1?: { playerId: string; cardIndex: number };
  card2?: { playerId: string; cardIndex: number };
}

/** Shape returned by GET /rooms and POST /rooms — matches server PublicRoom. */
export interface RoomInfo {
  code: string;
  host: string;
  players: string[];
  ready: string[];
  status: 'lobby' | 'playing' | 'ended';
  settings: Partial<GameSettings>;
}

export type RoomListItem = RoomInfo;

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`;
    try {
      const body = await res.json();
      if (body && typeof body === 'object') {
        // Prefer the human-readable message over the machine code
        const code = (body as { error?: unknown }).error;
        const msg = (body as { message?: unknown }).message;
        if (typeof msg === 'string' && msg && typeof code === 'string') {
          message = `${msg} (${code})`;
        } else if (typeof msg === 'string' && msg) {
          message = msg;
        } else if (typeof code === 'string') {
          message = code;
        }
      }
    } catch {
      // Unparseable error body — keep the status-based message
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface ServerUser {
  user: { id: string; email: string };
}

interface ServerRoom {
  room: RoomInfo;
}

export const gameApi = {
  async register(email: string, password: string): Promise<{ userId: string }> {
    const result = await request<ServerUser>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await this.login(email, password);
    return { userId: result.user.id };
  },

  async login(email: string, password: string): Promise<void> {
    await request<void>('/auth/session', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async logout(): Promise<void> {
    await request<void>('/auth/session', { method: 'DELETE' });
  },

  async getMe(): Promise<{ userId: string; email: string } | null> {
    try {
      const result = await request<ServerUser>('/auth/me');
      return { userId: result.user.id, email: result.user.email };
    } catch {
      return null;
    }
  },

  async createRoom(settings?: Partial<GameSettings>): Promise<RoomInfo> {
    const result = await request<ServerRoom>('/rooms', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
    return result.room;
  },

  async listRooms(): Promise<RoomListItem[]> {
    const result = await request<{ rooms: RoomListItem[] }>('/rooms');
    return result.rooms ?? [];
  },

  async joinRoom(code: string): Promise<RoomInfo> {
    const result = await request<ServerRoom>('/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    return result.room;
  },

  async leaveRoom(code: string): Promise<void> {
    await request<void>(`/rooms/${encodeURIComponent(code)}/leave`, { method: 'POST' });
  },

  async readyRoom(code: string): Promise<void> {
    await request<void>(`/rooms/${encodeURIComponent(code)}/ready`, { method: 'POST' });
  },

  async startRoom(code: string): Promise<void> {
    await request<void>(`/rooms/${encodeURIComponent(code)}/start`, { method: 'POST' });
  },

  async kickPlayer(code: string, targetUserId: string): Promise<void> {
    await request<void>(`/rooms/${encodeURIComponent(code)}/kick`, {
      method: 'POST',
      body: JSON.stringify({ targetId: targetUserId }),
    });
  },

  async getProfile(): Promise<unknown> {
    return await request<unknown>('/profile');
  },

  async updateProfile(data: { username?: string; avatarUrl?: string | null }): Promise<{ profile: { id: string; username: string; avatarUrl: string | null; createdAt: string } }> {
    return await request<{ profile: { id: string; username: string; avatarUrl: string | null; createdAt: string } }>('/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  /**
   * GET /:code/state — sanitized GameState from the Durable Object.
   * Returns null until the DO has state (e.g. lobby before start).
   */
  async getRoomState(code: string): Promise<GameState | null> {
    const result = await request<{ state: GameState | null }>(
      `/${encodeURIComponent(code.toUpperCase())}/state`,
    );
    return result.state ?? null;
  },
};
