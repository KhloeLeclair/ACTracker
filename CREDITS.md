# Credits

ACTracker uses code, research, and data from the projects below. *Animal Crossing: New Horizons* and all related trademarks are property of Nintendo; ACTracker is not affiliated with or endorsed by Nintendo.

## Code

| Project | Author | License | Used for |
|---|---|---|---|
| [MeteoNook](https://github.com/Treeki/MeteoNook) | Treeki (Ash "Ninji" Wolf) | GPL-3.0 | Weather forecasting. Ported to `src/shared/weather/` |
| [NHSE](https://github.com/kwsch/NHSE) | Kurt (Cuyler36) and contributors | GPL-3.0 | Save file format reverse engineering. Basis of `tsacnhsaves` |
| [tsacnhsaves](https://github.com/KhloeLeclair/tsacnhsaves) | Khloe Leclair | GPL-3.0-or-later | TypeScript save file parser derived from NHSE. Used directly via npm for save imports |
| [ac-nh-turnip-prices](https://github.com/mikebryant/ac-nh-turnip-prices) | Mike Bryant and contributors | MIT | Turnip price prediction. Ported to `src/shared/turnips/predict.ts` |

## Research

- [Ninji's ACNH weather RNG write-up](https://gist.github.com/Treeki/85be14d297c80c8b3c0a76375743325b) by Ash "Ninji" Wolf
- Ninji's turnip RNG reverse engineering (referenced by `ac-nh-turnip-prices`)

## Data

| Source | Contributors | License | Used for |
|---|---|---|---|
| [Nookipedia API](https://nookipedia.com/wiki/Nookipedia:API) | [Nookipedia](https://nookipedia.com/) contributors | CC-BY-SA 3.0 | Primary data source for villagers, fish, bugs, sea creatures, fossils, art, recipes, furniture, clothing, photos, interiors, gyroids, tools, and special NPCs |
| [ACNH Data Spreadsheet](https://docs.google.com/spreadsheets/d/13d_LAJPlxMa_DubPTuirkIV4DERBMXbrWQsmSh8ReK4) | Azarro and community | Community-compiled | Supplementary data for achievements, reactions, events, and fields not exposed by the Nookipedia API |
| [The Ultimate Catalogue](https://catalogue.ac/) CDN (`nh-cdn.catalogue.ac`) | catalogue.ac | - | Item images (used in place of acnhcdn.com, which is missing content from the 3.0.0 update onward) |
| [acnhcdn.com](https://acnhcdn.com/) | community | - | Art images |

## Runtime dependencies

All permissively licensed (MIT / Apache-2.0 / ISC). Main ones:

**Frontend**: [Vue 3](https://vuejs.org/), [Pinia](https://pinia.vuejs.org/), [vue-router](https://router.vuejs.org/), [Vite](https://vitejs.dev/), [Tailwind CSS v4](https://tailwindcss.com/), [Radix Vue](https://www.radix-vue.com/), [VueUse](https://vueuse.org/), [Lucide icons](https://lucide.dev/), [vuedraggable](https://github.com/SortableJS/vue.draggable.next), [xbr-js](https://github.com/carlosascari/xbr-js)

**Backend**: [Hono](https://hono.dev/), [Better Auth](https://www.better-auth.com/), [Drizzle ORM](https://orm.drizzle.team/), [Cloudflare Workers / D1 / Durable Objects](https://workers.cloudflare.com/)

**Shared**: [Zod](https://zod.dev/), [SheetJS CE](https://sheetjs.com/)

**Tooling**: [TypeScript](https://www.typescriptlang.org/), [Biome](https://biomejs.dev/), [vue-tsc](https://github.com/vuejs/language-tools)

Full list in [`package.json`](./package.json).

## License

ACTracker is licensed under [AGPL-3.0-or-later](./LICENSE). AGPL was chosen because `src/shared/weather/` derives from MeteoNook (GPL-3.0) and the [`tsacnhsaves`](https://www.npmjs.com/package/tsacnhsaves) npm dependency derives from NHSE (GPL-3.0); the network-use clause applies because ACTracker is a hosted web application.

Source: <https://github.com/KhloeLeclair/ACTracker>
