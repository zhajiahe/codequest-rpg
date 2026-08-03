# Topic pack checklist

**Creator guide:** [`docs/create-a-game.md`](../../../docs/create-a-game.md)

Every topic pack MUST complete these steps in order. Prefer
`npm run topic:new -- <pack-id>` (never overwrites), or copy
`pack.skeleton.json` into `packs/<topic-id>/pack.json` and fill each slot.
Also maintain `packs/<topic-id>/manifest.json` listing every placed event id.
The Zod schema in `../schema.ts` enforces the required slots — a pack with
missing slots fails at boot, never silently.

- [ ] **1. Topic outline** — `id`, `topic`, `version`, 3–5 `learningGoals`, `targetAudience`.
- [ ] **2. Placement bank** — exactly 5 fixed `placementQuestions` + `placementRubric`
      (`easyMaxCorrect` < `mediumMaxCorrect`; above medium = hard).
- [ ] **3. Story beats** — ordered `storyNodes` (min 3) with `prerequisites` and `unlocks` flags.
- [ ] **4. Worlds & scenes (multi-map)** — `maps[]` with **at least 2** bindings:
      - one `role: "hub"` (settlement / town square),
      - one `role: "boss"` (cave, dungeon, arena — a *different* Tiled map).
      Optional interiors use `role: "interior"`; overworld links use `role: "route"`.
      Each entry needs `tiledId` + `spawn` + **`weather`** (`clear|wind|rain|snow|fog`)
      (+ optional `widthPx`/`heightPx` for clamp fallbacks).
      Bind into the shared atlas via `world: { homeSettlementId, districtId, bossMapId? }`
      (see `packages/world/atlas.json` and `docs/authoring-pipeline.md`).
- [ ] **4b. Alive settlement standard** — if the hub is a **village / town / hamlet**,
      the Tiled map MUST read as a lived-in settlement at a glance (not optional
      fluff). Required features (Pipoya BaseChip + starter sprites cover these):
      - **several houses / buildings** (walls + roofs + doors — not empty grass),
      - **paths / plaza** linking buildings,
      - **a well** (or fountain / similar landmark),
      - **trees, bushes, flowers** in sparse authored clusters,
      - **gardens/crops and/or fenced pens** (everyday village work),
      - **purposeful props** (only where they explain work, navigation, or story),
      - **ambient settlers** near landmarks (fixed flavor lines; no flags / no RNG),
      - **fauna** near pens/paths when animal sprites exist (use harness
        `createAmbientAnimalEvent`); otherwise pens + keeper NPCs still required.
      Lesson NPCs sit by landmarks — not in a bare grid on empty grass.
      Prefer **base64** layer encoding in `.tmx` (CSV can produce `NaN` GIDs and
      break map load). No overlapping collidable props on walk routes.
      Use explicit `Ground`, `GroundDetail`, `BelowPlayer`, `Collision`, and
      `AbovePlayer` layers. Preserve negative space and a two-tile main route;
      never place props with a regular loop/grid. Resolve server coordinates
      from manifest anchors and pass `npm run maps:audit`.
      Target **16-bit JRPG vibes** (Pokémon/FF *feel* with licensed Pipoya/LPC art —
      never Nintendo rips). Regenerate shared maps with `npm run maps:generate`.
- [ ] **4c. Atmosphere** — every outdoor map declares authored `weather`. Routes should
      vary (wind/rain/snow) so the knowledge world feels alive. Weather is never rolled
      at playtime.
- [ ] **5. Puzzles** — one puzzle per beat per tier, pre-authored (`puzzleIdByTier`).
      Same concept, different scaffolding. No runtime sampling.
- [ ] **6. Bug boss** — one boss per tier (`bosses[]`), ordered moves with fixed damage.
      No random move selection. Wire the boss encounter on the **boss map**, with a
      deterministic warp from the hub (cave mouth, door, etc.).
- [ ] **7. Tier wiring** — `difficultyTiers.easy|medium|hard` reference exact puzzle/boss ids.
      Selection, never generation.
- [ ] **8. Flags + save + copy** — every flag used by gates declared in `variables[]`;
      fill `engineFlags`, `player`, `save` (schemaVersion + legacyMapIds), and `copy`
      (all HUD/dialogue/GUI strings). Never hard-code topic names in core.
- [ ] **9. Event manifest** — `manifest.json` lists mentor, lesson (`storyNodeId`),
      boss-entrance, boss-exit, boss-encounter, ambient NPC/animal ids with map + coords.
      Every `storyNodes[].npcEventId` and `mentorNpcId` must appear.
- [ ] **10. Topic module** — `src/modules/<pack-id>/` places events via harness factories
      (`createMentorEvent`, `createLessonEvent`, …). Register in server + client config.
- [ ] **11. Validate** — `npm run harness:check -- <pack-id>`; game boots; both maps load;
      playthrough of each tier reaches the completion screen.

## Required smoke / visual checks (before shipping)

- [ ] Fresh boot (`?newGame=1`) lands on hub; placement opens once.
- [ ] Legacy save (`simplemap` / pack `legacyMapIds`) migrates to hub spawn.
- [ ] Placement scoring matches rubric; objectives update.
- [ ] Proximity prompt near/far + facing; dismiss dialogue with Space/Enter once.
- [ ] All lesson NPCs visible with quest markers; strike-through on complete.
- [ ] Boss map enter / exit / resume; no out-of-bounds / void tiles.
- [ ] Boss battle + topic complete GUI; HUD objectives use pack copy.

## RPGJS lifecycle notes (do not rediscover)

- Lobby → map room creates a **new** player; register GUIs in `onJoinMap`.
- Never block `onConnected` on dialogs.
- Client `cq-boot`/`ready` after `sceneMap.onAfterLoading` before server GUIs.
- Reuse GUI instances (`player.gui` replaces handlers).
- Same-map load/remount race: migrate legacy maps in save strategy, not after load.
- Always pass **explicit pixel spawns** from pack maps (named "start" is unreliable).

Determinism rules: no `Math.random()` anywhere in pack-driven flows. Same
placement answers must always produce the same tier and the same content path.
Visual richness is an authoring standard — it does not introduce randomness.
