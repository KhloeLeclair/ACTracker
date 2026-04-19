# ACTracker

[![Source](https://img.shields.io/badge/source-github-blue)](https://github.com/KhloeLeclair/ACTracker) [![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0--or--later-green)](./LICENSE)

A collection tracker for *Animal Crossing: New Horizons*. Track fish, bugs, sea creatures, fossils, art, villagers, DIY recipes, Nook Miles achievements, furniture, clothing, photos, posters, reactions, songs, K.K. Slider records, and more — across as many villages as you like, with live weather and turnip price predictions on top.

**Not affiliated with, endorsed by, or sponsored by Nintendo.** *Animal Crossing: New Horizons* and all related names, logos, characters, and in-game assets are trademarks of Nintendo. This project is a fan-made tracker and relies entirely on community-contributed data and reverse-engineering research — see [CREDITS.md](./CREDITS.md) for the list of upstream projects.

## Features

- **Multi-village collection tracking** — track multiple islands against the same account, with per-village progress and cross-village comparisons.
- **Save file import** — drop in a decrypted AC:NH save folder and every villager, museum donation, recipe, catalog item, reaction, and Nook Miles achievement gets mapped to your tracker automatically.
- **Live weather forecasts** — per-village hourly weather, 7-day outlook, rain ranges, and meteor-shower countdowns, all computed locally from your village's weather seed using the algorithm reverse-engineered by Ash "Ninji" Wolf.
- **Turnip price predictor** — enter your buy price and sell slots as they come in and get pattern-aware per-slot predictions and best-slot recommendations.
- **Daily checklist** — per-village task list for dailies, weeklies, and ongoing tasks, with a game-date aware 5am-rollover and persistent state across devices.
- **Friends & shared profiles** — friend other players, browse their collections, and compare wishlist/needs/duplicates.
- **Dashboard** — your pinned villages, today's weather, turnip status, birthdays, active events, and what's "available now" critter-wise, all configurable.
- **Themed UI** — cozy AC aesthetic with light/dark modes and seasonal accent colors that shift across the year.

## Tech stack

- **Frontend**: Vue 3 (script-setup + Composition API), Pinia, vue-router, Vite, Tailwind CSS v4, shadcn-vue primitives
- **Backend**: Hono on Cloudflare Workers
- **Database**: Cloudflare D1 (SQLite) via Drizzle ORM
- **Live updates**: Cloudflare Durable Objects (hibernatable WebSockets)
- **Auth**: Better Auth with Discord OAuth
- **Save parsing**: [`tsacnhsaves`](https://github.com/KhloeLeclair/tsacnhsaves) — a TypeScript port of NHSE's save format work, published on npm
- **Tooling**: Biome (format + lint), vue-tsc (typecheck), pnpm workspaces, wrangler

## Development setup

Requires **Node 20+** and **pnpm 10+**.

```bash
# Install dependencies
pnpm install

# Apply D1 migrations to the local dev database
pnpm db:migrate

# Seed the reference-data tables (items, villagers, recipes, etc.)
# from the ACNH Data Spreadsheet — see CREDITS.md for attribution
pnpm db:seed
pnpm db:seed:apply

# Run the dev server (Vite + wrangler dev concurrently)
pnpm dev
```

The frontend runs at `http://localhost:5173` and proxies API requests to the wrangler dev server. To point at a real Cloudflare environment instead, set up `wrangler.toml` with your own D1 bindings, Durable Object namespace, and OAuth credentials.

### Everyday commands

```bash
pnpm dev           # dev server (fe + api concurrently)
pnpm build         # production build
pnpm tsc           # full project typecheck via vue-tsc
pnpm check         # Biome format + lint check
pnpm check:fix     # Biome check with auto-fixes applied
pnpm format        # Biome format --write
pnpm db:migrate    # apply pending D1 migrations locally
pnpm deploy        # build + wrangler deploy
```

### Project layout

```
src/
├── client/              # Vue 3 SPA
│   ├── assets/styles/   # theme.css — design tokens, utility classes, blob shapes
│   ├── components/      # shared components (layout, collection, dashboard, forms, ui, ...)
│   ├── composables/     # useVillageWeather, useItemName, useTheme, ...
│   ├── lib/              # api client, save-file parsing bridge, persistent caches
│   ├── pages/           # route-level views
│   └── stores/          # Pinia stores (village, collection, items, turnips, itemDetail, ...)
├── server/              # Hono routes + Cloudflare Worker entry
│   ├── routes/          # /villages, /collections, /items, /friends, /search, /turnips, ...
│   ├── durable-objects/ # live-session (hibernatable WebSockets for live updates)
│   └── db/              # Drizzle schema + seed SQL
└── shared/              # Code shared between client and server
    ├── weather/         # Weather forecasting (ported from MeteoNook — GPL-3.0)
    ├── turnips/         # Turnip prediction (ported from ac-nh-turnip-prices — MIT)
    └── types.ts, constants.ts, item-image.ts
migrations/              # D1 schema migrations
scripts/                 # One-off data import + porting scripts
```

## License

ACTracker is licensed under the **GNU Affero General Public License v3.0 or later** (AGPL-3.0-or-later). See [LICENSE](./LICENSE) for the full text.

AGPL-3.0 was chosen because the project incorporates code derived from two GPL-3.0 projects (MeteoNook for weather and NHSE for save file parsing), and because as a hosted web application the network-use clause of AGPL is the honest fit for the spirit of those upstream licenses. If you run a modified version of ACTracker on a public server, you are required to make the modified source available to your users.

## Credits

Every piece of game data, every reverse-engineered algorithm, and every community tool this project depends on is credited in [CREDITS.md](./CREDITS.md) and in the in-app `/credits` page. This project would not exist without years of community work on ACNH data, save formats, and game-engine reverse engineering — please go thank those people.
