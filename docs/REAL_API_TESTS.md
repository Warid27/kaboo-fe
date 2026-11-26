# Real API Testing Plan

## Objective
- Validate end-to-end flows against the deployed Cloudflare Worker API (`kaboo-api`): create room, join room, start game, fetch state, optional move.
- **Status**: `src/test/onlineApi.test.ts` now runs local HTTP/WebSocket protocol integration tests. It uses a deterministic server fixture, not the deployed Worker. Real Worker verification is separate.

## Prerequisites
- **Deployed `kaboo-api` Worker** (default `https://kaboo-api.warid.web.id`).
- **Credentials**: none required — auth uses an HttpOnly session cookie set by the API on register/login.
- **Dependencies**: `ws` package installed (dev) to polyfill WebSocket in `jsdom`.
- **Warning**: Use a dedicated testing account; room creation counts against the API's per-account room cap.

## Configuration
1. Point `NEXT_PUBLIC_API_URL` at the deployed Worker (default `https://kaboo-api.warid.web.id`):
   ```env
   NEXT_PUBLIC_API_URL=https://kaboo-api.warid.web.id
   ```


## Test Strategy
- Use Vitest in jsdom environment; use `gameApi` + `kabooSocket` from the FE.
- **WebSocket Polyfill**: `setup.ts` injects `ws` into `global.WebSocket` in `jsdom`.
- Authenticate by registering/logging in against the Worker API; the HttpOnly cookie authenticates the WS upgrade.
- Keep production checks separate from the default frontend suite; use dedicated test accounts and clean up created rooms.
- Keep assertions high-level to avoid coupling to internal game details.

## Test Flow (2-Player Perspective)
1. **Create Lobby**: Host signs in, creates game. Verify `gameId` and `roomCode`.
2. **Join Lobby**: Guest signs in, joins with `roomCode`. Verify success.
3. **Start Game**: Host starts game. Verify sanitized state phase is `initial_look` and 2 players exist.
4. **Play Game**:
   - Identify current turn owner (Host or Guest).
   - Switch session to active player.
   - Perform `DRAW_FROM_DECK`. Verify `turnPhase` -> `action`.
   - Perform `SWAP_WITH_OWN`. Verify turn passes to opponent.
5. **Subscribe (Realtime)**:
   - Connect the waiting player to the room's Durable Object WebSocket.
   - Active player performs a move through the WebSocket.
   - Verify the waiting client receives a sanitized `state` update.

## Risks and Mitigations
- **WebSocket in Test Env**: `jsdom` lacks WebSocket. Mitigation: Polyfilled `ws` in `setup.ts`.
- **Turn Order Randomness**: Backend randomizes start order. Mitigation: Test dynamically checks `currentTurnUserId` to decide who plays.
- Flakiness from network or backend availability → use env guard and minimal assertions.

## Running
- `pnpm test` runs the frontend suite, including local transport integration, without contacting production.
- `pnpm exec vitest run src/test/onlineApi.test.ts` runs just the local protocol fixture.
- From `kaboo-api`, run its dedicated Worker wire test suite for real HTTP/WebSocket backend behavior.
- Verify production separately through the deployed frontend using two independent browser sessions and dedicated test accounts. The frontend fixture does not verify real cookie behavior, hidden-card privacy or production game state.

## Maintenance
- Keep API routes in gameApi aligned with backend function names.
- Update assertions if backend response shape evolves.
