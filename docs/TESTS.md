# Frontend Test Plan

## Objective
- Provide confidence in core Kaboo gameplay flows through automated tests.
- Cover state management, UI behavior, and frontend HTTP/WebSocket protocol integration for offline and online modes.

## Test Suites
All suites live in `src/test` and run with `pnpm test`.

- **Pure logic and small stores**
  - `gameEngine.test.ts`: `GameEngine` rules on their own: dealing, draw guards, swap and discard (with and without effect cards), turn order, auto KABOO on an empty deck, the final-round countdown and scoring (KABOO penalty, ties, target score).
  - `cardUtils.test.ts`: deck size and ids, shuffle, dealing, card values (red J/Q/K = 0, jokers = -1), score sums and effect mapping.
  - `storeHelpers.test.ts`: room codes, mock players and turn log entries.
  - `statsStore.test.ts`: local stats store (rounds, wins, best score, KABOO calls, persistence).
  - `replayStore.test.ts`: undo history (50-entry cap, undo order) and `captureSnapshot` copying.
  - `authHelpers.test.ts`: test-only sign-in helpers in `apiTestHelpers.ts` (mocked `gameApi`).
- **Offline game store** (`useOfflineStore`)
  - `gameActions.test.ts`, `gameFlow.test.ts`, `gameTurnsScoring.test.ts`: draw, swap, discard, effects, phases, KABOO and scoring.
  - `finalRoundScoring.test.ts`, `botSwapEffectFinalRound.test.ts`: final round reaching the scoring screen, bot swaps into effect cards.
  - `offlineSettings.test.ts`, `offlineTapLifecycle.test.ts`: lobby settings survive game start; tap window open and close.
  - `scenario/*.test.ts`: 35+ gameplay scenarios (scoring edge cases, taps, bots, seeded simulation).
- **Offline UI regressions** (React Testing Library)
  - `offlineInteractionRegression.test.tsx`, `offlineSwapSelection.test.tsx`, `offlineMatchContinuation.test.tsx`.
  - `docsStaticExportNav.test.tsx`: `/docs` navigation works in the static export.
- **Online store and API client**
  - `onlineStore.test.ts`: `useOnlineStore` actions, sync and error handling.
  - `gameApi.test.ts`: Worker routes, request bodies and error mapping.
- **Component & Routing Tests**
  - `onlineComponents.test.tsx`
- **Transport Integration Tests**
  - `onlineApi.test.ts`

## Prerequisites
- **Node & pnpm** installed.
- **Vitest setup** is already configured via `vitest.config.ts` and `src/test/setup.ts`.
- The transport integration suite starts an ephemeral loopback HTTP/WebSocket fixture using the installed `ws` dependency. No deployed Worker, credentials, or production network access is required.

## Test Strategy
- Use Vitest in `jsdom` environment for all frontend tests.
- **WebSocket Polyfill**: `src/test/setup.ts` injects `ws` into `global.WebSocket` for Durable Object WebSocket tests.
- Keep unit tests focused:
  - Stores: assert state transitions and API calls, not DOM.
  - Components: assert rendered output and callback wiring, not store internals.
- The transport integration suite overrides the API URL with its loopback address and restores it after the suite. It runs by default, with or without a production API URL.
- Prefer high-level assertions over deeply coupling to internal implementation details.

## Store Tests
1. **Online Store (`useOnlineStore`)**
   - Initial state and `resetStore`.
   - `syncFromRemote` mapping from backend `GameState` to local fields.
   - Online actions:
     - `createGame`, `joinGame`, `startGame`, `updateSettings`.
     - `playMove` locking, `leaveGame`, `endGame`, `kickPlayer`.
   - Error handling:
     - API failures show toasts and avoid partial state updates.
     - Subscription error `"You are not in this game"` resets client and shows “Kicked from game” toast.
2. **Offline Store (`useOfflineStore`)**
   - Scenario tests under `src/test/scenario` cover:
     - Kaboo scoring edge cases.
     - Tap / snap interactions.
     - Bot behavior and offline-only flows.
3. **API Client (`gameApi`)**
   - Unit tests verify:
     - Correct Worker route paths and request bodies.
     - Error mapping from `{ error, message }` responses to readable messages.

## Component & Route Tests
1. **Lobby**
   - `OnlineLobbyScreen`:
     - Host vs guest behavior (host sees End Game button, guest does not).
     - Correct `isHost`, `isReady`, and `canStart` props derived from online store.
   - `LobbyView`:
     - Renders player list and room code for online games.
     - Start button disabled until all other players are ready.
     - Click handlers for Back, Ready, Leave, and optional End Game.
2. **Game Board**
   - `OnlineGameBoard`:
     - Passes `currentPlayerIndex`, `gamePhase`, and `turnPhase` into `GameBoardLayout`.
     - Implements a turn timer that counts down each second when it is the local player’s turn.
3. **Scoring**
   - `OnlineScoringScreen`:
     - Displays final scores and winner.
     - “Play Again” button either starts next round or resets to a new match via store actions.
4. **Route `/multiplayer`**
   - Renders:
     - `OnlineLobbyScreen` when `screen = "lobby"`.
     - `OnlineGameBoard` when `screen = "game"`.
     - `OnlineScoringScreen` when `screen = "scoring"`.
   - When `screen = "home"`, shows loading then redirects to `/` using `next/navigation` router.

## Frontend Transport Integration
Implemented in `src/test/onlineApi.test.ts` using the real frontend client and a local protocol fixture:
1. Register, login, read the session response and handle empty logout responses.
2. Create, list, join, ready and leave a room; preserve structured API errors and read game state.
3. Receive WebSocket state, send a game action, reconnect after an unexpected closure, and stop reconnecting when kicked.

The fixture verifies client transport and protocol handling, not real backend session security or game rules. Run the backend wire suite and browser UAT separately for those guarantees.

## Running
- All frontend tests (unit, scenario, component and local transport integration):
  - `pnpm test`
- Gameplay scenarios only:
  - `pnpm test:scenario`
- Specific suites:
  - Store and component tests only:
    - `pnpm test src/test/onlineStore.test.ts src/test/onlineComponents.test.tsx src/test/gameApi.test.ts`
  - Local transport integration (no production traffic):
    - `pnpm test src/test/onlineApi.test.ts`

## Known Gaps
- No coverage report is configured (`@vitest/coverage-v8` is not installed).
- No browser end-to-end suite (Playwright or Cypress).
- Not covered by tests yet: `sounds.ts`, `devStore.ts`, `useProfile`, and the `/auth` and `/profile` pages.
- Local stats are never recorded during real offline play (see "Local stats" in `docs/DEV.md`), so there is no test for that flow yet.
- `pnpm lint` reports 5 `no-empty` errors in `HomeScreen.tsx` and `kabooSocket.ts`, and `tsc -p tsconfig.json` reports type errors in older test files. CI runs neither, only `pnpm test` and `pnpm build`.

## Maintenance
- Keep `gameApi`/`kabooSocket` helpers aligned with `kaboo-api` Worker routes and WS message types.
- Update tests when:
  - Game phases or turn logic change.
  - New multiplayer features are added (e.g., new actions or views).
- Use scenario tests (`src/test/scenario`) to capture complex gameplay regressions without over-coupling to implementation details, including:
  - Final-round count: last bot's turn ends → `screen: 'scoring'` (see `src/test/finalRoundScoring.test.ts`).
  - Final-round bot swap/effect lifecycle: swap into an effect card resolves via `selectCard`/`confirmEffect` and opens the tap window.

