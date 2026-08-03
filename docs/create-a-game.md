# Create a CodeQuest learning game (reproducible template)

Anyone can ship a new educational RPG topic by **filling slots** — not inventing a new engine.

## Fixed loop (do not change)

```
boot → placement (5 Qs) → difficulty tier
     → hub settlement (mentor + lesson NPCs)
     → puzzles by tier → boss map → complete
```

Same answers ⇒ same tier ⇒ same content. No playtime RNG.

## 30-minute path

### A) From a blank topic id

```bash
npm run topic:new -- my-topic
```

Then:

1. Fill `packages/content/packs/my-topic/pack.json` using `templates/pack.skeleton.json` + `templates/checklist.md`.
2. Fill `manifest.json` event ids/coords to match your module.
3. Expand `src/modules/my-topic/server.ts` with harness factories only (`createMentorEvent`, `createLessonEvent`, …).
4. Register the module in `src/server.ts` and `src/config/config.client.ts`.
5. Export pack JSON in `packages/content/index.ts` and add to `codequest-core/pack.ts` `PACK_RAW`.
6. Bind `world: { homeSettlementId, districtId, bossMapId }` and per-map `weather`.
7. `npm run harness:check -- my-topic` (must PASS).
8. `CODEQUEST_PACK=my-topic VITE_CODEQUEST_PACK=my-topic npm run dev`

### B) From an article or prompt (authoring time)

```bash
npm run topic:from-source -- --url https://example.com/article
# or
npm run topic:from-source -- --prompt "Teach SQL joins" --id sql-joins --settlement prompt-plaza
```

Then refine pack copy/puzzles by hand, re-run `harness:check`.

## Shared knowledge world

Settlements and routes live in `packages/world/atlas.json`.

| Settlement | Kind | Home for |
|------------|------|----------|
| gopher-hamlet | village | go-basics |
| prompt-plaza | town | agentic-vs-genai |
| null-peak | dungeon approach | exploration |

Add a **district** for your pack; later connect more towns with routes.

**Rule:** never register the same hub map id from two modules (wipes NPCs). Hub→route warps go in the **topic** module; `codequest-world` owns route maps only.

## Atmosphere checklist

- Every outdoor map: `weather: clear|wind|rain|snow|fog`
- Follow `docs/art-direction.md`; start from the shared `blank`, `stamp`,
  building, tree, fence, and layered `writeTmx` primitives in
  `scripts/generate-village-maps.mjs`.
- Every authored map uses `Ground`, `GroundDetail`, `BelowPlayer`, `Collision`,
  and `AbovePlayer`; canopy art belongs above the player.
- Hub looks readable: no more than three landmarks, quiet negative space,
  clustered props, and a two-tile main route.
- Put coordinates in `manifest.json` and resolve them with `eventAnchor()`;
  route anchors live in the atlas. Never repeat event pixel literals in a
  server module.
- A new district needs its own composition. Do not copy another district's TMX.
- Prefer base64 TMX; `npm run maps:generate` for shared maps
- Run `npm run maps:audit` after every map or event change.

## Demo both reference games

```bash
npm run dev
# http://localhost:5173/?newGame=1

npm run dev:agentic
# http://localhost:5173/?pack=agentic-vs-genai&newGame=1
```

Automated demo smoke (server must be running):

```bash
npm run smoke:demo
npm run smoke:demo:agentic
```

## Definition of done

- [ ] `harness:check` PASS
- [ ] Fresh boot shows placement + objectives
- [ ] All lesson NPCs visible with quest `!`
- [ ] Dialogue dismisses with Space/Enter
- [ ] Cave enter/exit; boss completable
- [ ] Weather visible on rainy/snowy/windy maps
- [ ] Checklist in `packages/content/templates/checklist.md` complete
- [ ] `npm run quality:check` PASS
- [ ] `npm run visual:check` PASS against approved title layouts

See also: [rpg-template.md](rpg-template.md), [authoring-pipeline.md](authoring-pipeline.md), [reproducibility.md](reproducibility.md).
