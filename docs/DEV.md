# Developer Documentation & Project Status Analysis

**Version:** 2.0.0  
**Last Updated:** 2026-12-14  
**Status:** Single player vs bots, online multiplayer (Cloudflare Worker API `kaboo-api`), auth and profile. Deployed as a static export on Cloudflare Pages.

## Table of Contents

1. [Project Overview](#project-overview)
2. [Tech Stack](#tech-stack)
3. [PWA & Routing](#pwa--routing)
4. [Already Implemented](#already-implemented)
    - [Core Game Logic](#core-game-logic)
    - [State Management](#state-management)
    - [UI Components & UX](#ui-components--ux)
    - [Offline Mode & AI](#offline-mode--ai)
5. [Missing Features & Gaps](#missing-features--gaps)
    - [Online Multiplayer](#online-multiplayer)
    - [Backend & Persistence](#backend--persistence)
    - [Authentication](#authentication)
    - [Testing & QA](#testing--qa)
6. [Getting Started](#getting-started)

---

## Project Overview

**Kaboo Frontend** is a web-based implementation of the card game "Kaboo" (similar to Golf or Cabo). It is a client-only Next.js app built as a static export (`output: 'export'`) and hosted on Cloudflare Pages. It offers single player against AI bots, which runs entirely in the browser, and online multiplayer through the separate `kaboo-api` Cloudflare Worker (REST plus WebSocket Durable Objects). It aims for a high-fidelity visual experience with smooth animations.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS + Shadcn UI
- **State Management:** Zustand
- **Animations:** Framer Motion
- **Testing:** Vitest + React Testing Library
- **Routing:** Next.js App Router

---

## PWA & Routing

Kaboo is installable as a Progressive Web App (PWA) with a service worker and web app manifest.

- **Canonical routes:**
- `/` – Home screen and mode selection
- `/single` – Offline mode vs bots (uses the `offlineStore` and `GameEngine`)
- `/multiplayer` – Online mode vs other players (backed by `onlineStore`, the Worker REST API, and WebSocket Durable Objects)
- `/docs` – In-app documentation (player guide + developer docs)
- `/auth/login` – Email/password login via the Worker API (`POST /auth/session`)
- `/auth/register` – Email/password signup (`POST /auth/register`)
- `/verified` – Simple confirmation page after email verification
- `/profile` – User profile: username, avatar URL, stats, and recent game history
- A global profile button is rendered in the top-right on non-game pages. It:
  - Opens the login screen when no user is signed in.
  - Shows a small menu with **My Profile** and **Log Out** when a user (including anonymous) is signed in.
- Legacy routes `/offline` and `/online` have been removed from the App Router. Any historic references should be updated to `/single` and `/multiplayer`.

### Service worker behavior

- The service worker script lives at `public/sw.js` and is registered from `src/app/providers.tsx`.
- Registration is **production-only**:
  - In `next dev`, the service worker is intentionally not registered to avoid stale-cache issues while developing.
  - In a production build (`pnpm build`, then serve `out/` with a static server; `next start` does not work with `output: 'export'`), the service worker precaches the shell and core assets, enabling offline play for the main flows.
- The install experience is driven by the `beforeinstallprompt` event:
  - When the browser emits `beforeinstallprompt`, the app shows a Sonner toast with an “Install Kaboo” action.
  - The handler stores the deferred prompt event and calls `prompt()` only when the user clicks the install action.
- Background music tracks (`/kaboo-1.mp3`, `/kaboo-2.mp3`) are served from `public/` and cached at runtime by the service worker using a dedicated audio cache when `request.destination === "audio"`. This keeps music responsive while avoiding bloating the precache.

### Manifest, icons, and screenshots

- Manifest: `public/manifest.json`
  - Provides app name, start URL, theme, icons, and screenshots.
  - Uses both `any` and `maskable` icon purposes so Chrome has valid generic icons while still supporting maskable shapes.
- Icons:
  - `public/web-app-manifest-192x192.png`
  - `public/web-app-manifest-512x512.png`
- Screenshots:
  - `public/screenshot-mobile.png` – narrow (mobile) preview
  - `public/screenshot-desktop.png` – wide (desktop) preview

When debugging installability issues, use Chrome DevTools → Application → Manifest to verify that:

- The manifest reports the app as installable.
- At least one icon is ≥144×144 with `purpose` including `any`.
- The screenshots match the sizes declared in the manifest.

## Already Implemented

### Core Game Logic
The core rules and mechanics of Kaboo are fully implemented in the frontend logic.
- **Card System:** Complete deck management including creation, shuffling, dealing, and discard pile logic.
- **Turn Management:** State machine handling all turn phases:
    - `draw` (from deck or discard pile)
    - `action` (play card, use power)
    - `effect` (resolving card powers)
    - `tap_window` (opportunity to snap/tap cards)
    - `end_turn`
- **Card Effects:** Implementation of all standard card powers:
    - Peek Own Card (7, 8)
    - Peek Opponent Card (9, 10)
    - Blind Swap (J)
    - Semi-Blind Swap (Q)
    - Full Vision Swap (K)
- **Kaboo Mechanic:** Logic for calling "Kaboo", triggering the final round, and calculating scores.
- **Scoring:** Automatic score calculation based on card values and penalty logic.

### State Management
The application uses **Zustand** for a centralized, reactive game store.
- **Offline store:** `offlineStore.ts` holds single-player state and delegates rule logic to the pure functions in `src/engine/gameEngine.ts` (deal, draw, swap, discard, effects, turns, KABOO and scoring). Bot turns are driven from the store using `src/lib/botAI.ts`.
- **Online store:** `onlineStore.ts` mirrors the server state received from the `kaboo-api` Worker and sends player actions over REST and WebSocket (`src/services/gameApi.ts`, `src/services/kabooSocket.ts`).
- **Legacy slices:** `src/store/slices/*` (lobby, card, turn, effect and tap actions) predate the engine. Nothing imports them any more; treat them as dead code.
- **Type Safety:** Comprehensive TypeScript definitions in `src/types/game.ts` ensuring type safety across the store and components.

### UI Components & UX
A polished user interface using Shadcn UI components and custom game elements.
- **[Card Design Guide](./card-design.md):** Instructions for customizing card visuals.
- **Game Board:** Responsive layout supporting up to 8 players.
- **Animations:** Extensive use of Framer Motion for:
    - Card dealing and shuffling.
    - "Flying cards" effect when moving between hands and piles.
    - Smooth transitions for UI overlays.
- **Interactive Elements:**
    - `PlayerHand`: Interactive card container for the user.
    - `OpponentHand`: Compact view for AI/remote players.
    - `ActionButtons`: Context-aware buttons for game actions.
    - `EffectOverlay`: Visual cues during card effect resolution.
- **Lobby:** Functional setup screen for customizing game rules (bot difficulty, player count).
- **Settings:** In-game Settings modal exposes key bindings, master/SFX volume, per-sound-category toggles (including background music), theme mode, and a selectable background music track.

### Offline Mode & AI
A robust single-player mode against computer opponents.
- **Bot AI Engine:** `src/lib/botAI.ts` implements decision-making logic.
    - **Difficulty Levels:** Easy, Medium, Hard.
    - **Memory Simulation:** Bots "remember" cards they've seen based on a reliability factor (Easy bots forget more often).
    - **Heuristics:** Logic for deciding when to swap, when to use effects, and when to call Kaboo.
- **Simulation:** `simulateBotTurn` action automatically executes bot moves with realistic delays.

---

## Missing Features & Gaps

### Online Multiplayer
The multiplayer experience is backed by the Cloudflare Worker API (`kaboo-api`) but still needs hardening.
- **Networking Layer:** REST (`/rooms`, `/auth/*`) plus WebSocket Durable Objects (`/:code/ws`, `/:code/state`) for lobby creation, joining, ready states, and game progression.
- **Lobby Logic:** `createGame`, `joinGame`, `readyRoom`, `startRoom`, `leaveRoom`, and related flows are implemented against the Worker API and D1 registry.
- **Synchronization:** Realtime listeners keep clients in sync, but edge cases and reconnect behavior still need more testing and polish.

### Backend & Persistence
- **API:** The `kaboo-api` Worker exposes REST routes for auth, rooms, and profile management (`/auth/*`, `/rooms`, `/profile`).
- **Database:** D1 tables store:
    - User accounts and profiles.
    - Match metadata and game state.
    - Basic match history for the profile page.
- **Still Missing / Planned:**
    - Public leaderboards.
    - Long-term analytics / telemetry.
    - Admin tooling and data cleanup routines.

### Authentication
- **User System:** Email/password auth is implemented via the Worker API with HttpOnly session cookies.
    - `/auth/register` – creates an account and sends a verification email.
    - `/auth/login` – logs in with email/password.
    - `/verified` – landing page after email verification.
- **Profiles:** A real profile layer now exists:
    - `/profile` renders username, avatar URL, join date, aggregate stats, and recent games.
    - Users can edit username and avatar URL, which are persisted in the backend.
- **Known Gaps:**
    - No social login providers configured yet.
    - No in-app password reset/change UI.

### Testing & QA
- **Test Coverage:** Unit, scenario, component and local HTTP/WebSocket transport integration tests run via `pnpm test` (see `docs/TESTS.md`). Real Worker wire tests and browser UAT remain separate (see `docs/REAL_API_TESTS.md`). No coverage report is configured yet.
- **E2E Testing:** No browser-level End-to-End (Cypress/Playwright) test suite is set up yet.
- **Undo:** `replayStore` and `snapshotHelper` exist and are unit tested, but the live offline store never records snapshots and the undo button is disabled (`OfflineGameBoard` passes `canUndo={false}`).
- **Local stats:** `statsStore` (rounds, wins, best score, KABOO calls) is shown on the home screen and in the Stats modal, but the live offline store never calls `recordRound`, so the numbers stay at 0. The only caller is the unused `store/slices/turnActions.ts`.
- **Edge Cases:** Complex interaction chains (e.g., multiple taps in quick succession, reconnects, and race conditions in multiplayer) still need more robust stress testing.

---

## Getting Started

The project uses pnpm (the lockfile is `pnpm-lock.yaml`). See the README for environment variables.

### Installation
```bash
pnpm install
```

### Development
```bash
pnpm dev
```

### Testing
```bash
pnpm test           # all suites once
pnpm test:watch     # watch mode
pnpm test:scenario  # gameplay scenarios only
```

### Production build
```bash
pnpm build          # static export in out/
pnpm dlx serve out  # preview it locally
```
