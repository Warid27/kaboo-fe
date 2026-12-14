# Kaboo - Card Game

Kaboo is a web card game built with Next.js, React and TypeScript. You can play it against bots in the browser, or online against other players through the Kaboo API (a Cloudflare Worker).

Live site: https://kaboo.warid.web.id/

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router, static export)
- **Language:** [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) (Radix UI)
- **State Management:** [Zustand](https://github.com/pmndrs/zustand)
- **Data Fetching:** [TanStack Query](https://tanstack.com/query/latest)
- **Animations:** [Framer Motion](https://www.framer.com/motion/)
- **Form Validation:** [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/)
- **Testing:** [Vitest](https://vitest.dev/) + [React Testing Library](https://testing-library.com/) (jsdom)
- **Hosting:** Cloudflare Pages (frontend), Cloudflare Worker `kaboo-api` (backend, separate repository)

## Features

- **Single player (`/single`):** play against 1–7 bots with easy, medium or hard difficulty. Runs fully in the browser.
- **Online multiplayer (`/multiplayer`):** create or join a room by code, ready up and play in real time over a WebSocket. Shown on the home screen when `NEXT_PUBLIC_IS_ONLINE=true`.
- **Accounts (`/auth/login`, `/auth/register`, `/profile`):** email and password sign-in through the API, with a profile page for username, avatar and match history.
- **Full rule set:** all card effects, the tap (snap) window, calling KABOO, multi-round scoring to a target score and the optional Matt's Pairs rule. See [docs/GAME_RULES.md](docs/GAME_RULES.md).
- **Settings:** custom key bindings, volume and per-sound toggles, background music track and theme.
- **PWA:** installable, with a service worker that caches the app for offline single-player play.
- **In-app docs (`/docs`):** player guide and developer notes.

## Getting Started

You need [Node.js](https://nodejs.org/) 20 or newer and [pnpm](https://pnpm.io/) 9.

```bash
git clone https://github.com/Warid27/kaboo-fe.git
cd kaboo-fe
pnpm install
cp .env.example .env.local   # then edit the values
pnpm dev
```

Open http://localhost:3000.

### Environment variables

| Variable | Default | What it does |
|----------|---------|--------------|
| `NEXT_PUBLIC_API_URL` | empty | Base URL of the `kaboo-api` Worker, for example `http://localhost:8787` when running the API locally, or `https://kaboo-api.warid.web.id`. Needed for online play, sign-in and profiles. |
| `NEXT_PUBLIC_IS_ONLINE` | `false` | Set to `true` to show the online multiplayer entry on the home screen. |
| `NEXT_PUBLIC_DEBUG_MODE` | `false` | Set to `true` to show the floating DEV tools button for layout debugging. |

`NEXT_PUBLIC_*` values are baked into the build, so rebuild after changing them.

## Scripts

| Command | What it does |
|---------|--------------|
| `pnpm dev` | Start the development server (the service worker is off in dev). |
| `pnpm build` | Build the static site into `out/`. |
| `pnpm lint` | Run ESLint. |
| `pnpm test` | Run every Vitest suite once (unit, scenario, component and local transport tests). |
| `pnpm test:watch` | Run Vitest in watch mode. |
| `pnpm test:scenario` | Run only the gameplay scenario tests in `src/test/scenario`. |
| `pnpm test:ui` | Open the Vitest UI for the scenario tests. |

The app is built with `output: 'export'`, so `pnpm start` (`next start`) does not serve it. To preview a production build, serve the `out/` folder with any static file server, for example `pnpm dlx serve out`.

## Testing

All tests live in `src/test` and run with `pnpm test`. They need no network access: the online transport tests start a local HTTP and WebSocket fixture. See [docs/TESTS.md](docs/TESTS.md) for what each suite covers, and [docs/REAL_API_TESTS.md](docs/REAL_API_TESTS.md) for how to check the deployed API separately.

## Deployment

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. `pnpm test` must pass.
2. `pnpm build` creates the static export in `out/` with the production API URL.
3. `wrangler pages deploy` publishes `out/` to the Cloudflare Pages project `kaboo`.

The workflow needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Open pull requests against `main`; merging deploys to the live site.

## Project Structure

```
src/
├── app/          Next.js routes: /, /single, /multiplayer, /docs, /auth/*, /profile, /verified, /dev/*
├── components/   UI: game board, lobby, scoring, home, docs and shadcn/ui primitives in ui/
├── engine/       gameEngine.ts, pure rule and state-transition logic for single player
├── hooks/        React hooks (keyboard shortcuts, profile, animation config)
├── lib/          cardUtils.ts (deck, values, effects), botAI.ts (bots), sounds.ts
├── services/     gameApi.ts (REST client) and kabooSocket.ts (WebSocket client)
├── store/        Zustand stores: offlineStore, onlineStore, settingsStore, statsStore, replayStore
├── test/         Vitest suites and helpers
└── types/        game.ts, Zod schemas and shared types
docs/             Game rules, developer notes, test plans and card design guide
public/           PWA manifest, service worker, icons and music
```

## Documentation

- [docs/GAME_RULES.md](docs/GAME_RULES.md): full game rules
- [docs/DEV.md](docs/DEV.md): developer notes and project status
- [docs/TESTS.md](docs/TESTS.md): frontend test plan
- [docs/REAL_API_TESTS.md](docs/REAL_API_TESTS.md): checking the deployed API
- [docs/card-design.md](docs/card-design.md): customizing card visuals

## Contributing

Contributions are welcome. Please run `pnpm lint` and `pnpm test` before opening a pull request.

## License

This project is licensed under the MIT License.
