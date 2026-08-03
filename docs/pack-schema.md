# Content pack schema reference

Source of truth: `packages/content/schema.ts` (Zod). `validateContentPack()`
runs at server boot; a pack that fails validation prevents the game from
starting — never a silent fallback. Cross-check events with
`packages/content/packs/<id>/manifest.json` via `npm run harness:check`.

## Architecture

```
packages/content/packs/<id>/pack.json   # pedagogy + copy + map roles
packages/content/packs/<id>/manifest.json
src/modules/codequest-core/             # reusable harness (logic, HUD, events)
src/modules/<id>/                       # place/bind events only
```

Active pack = `CODEQUEST_PACK` env (default `go-basics`).

## Top-level shape

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | kebab-case topic id (`go-basics`) |
| `topic` | string | display name (`Golang`) |
| `version` | string | semver |
| `learningGoals` | string[] | 3–5 entries |
| `targetAudience` | string | who the pack is for |
| `placementQuestions` | question[] | **exactly 5**, fixed order |
| `placementRubric` | object | `easyMaxCorrect < mediumMaxCorrect`; above medium ⇒ hard |
| `difficultyTiers` | object | `easy` / `medium` / `hard`, each `{ hintsEnabled, puzzleIds[], bossId }` |
| `storyNodes` | node[] | min 3, ordered beats |
| `puzzles` | puzzle[] | min 3, all tiers pre-authored |
| `bosses` | boss[] | min 1 (one per tier recommended) |
| `maps` | binding[] | **min 2**: hub (`role:"hub"`) + boss (`role:"boss"`); optional `route` / interiors. Each `{ id, tiledId, role, spawn, weather, widthPx?, heightPx? }` |
| `world` | object? | `{ homeSettlementId, districtId, bossMapId? }` → `packages/world/atlas.json` |
| `variables` | decl[] | every flag used by gates / engineFlags / unlocks |
| `mentorNpcId` | string | event id of the mentor (must exist in manifest) |
| `engineFlags` | object | `{ difficulty, placementCorrect, topicComplete, bossBeaten }` |
| `player` | object | `{ name, graphic }` |
| `save` | object | `{ schemaVersion, legacyMapIds[] }` |
| `copy` | object | all player-facing strings (HUD, mentor, cave, complete) — use `{{topic}}`, `{{hubName}}`, `{{bossName}}`, `{{mentorTitle}}`, `{{title}}` |

## Settlement visual standard

When the hub is a village/town, the Tiled map must include houses (walls+roofs+doors),
trees, a well/landmark, and paths — see `templates/checklist.md` step 4b. Schema
enforces scene count; visual quality is a checklist gate before shipping.

## Story node

```json
{
  "id": "node-vars",
  "order": 0,
  "title": "Variables & Types",
  "prerequisites": [],
  "dialogue": ["line 1", "line 2"],
  "puzzleIdByTier": { "easy": "...", "medium": "...", "hard": "..." },
  "unlocks": ["cq_node_vars_done"],
  "npcEventId": "npc-go-vars"
}
```

## Puzzle

Types: `choose-correct`, `spot-the-bug`, `order-concept`.
`correctId` must be one of `choices[].id` (validated). `explanation` is
required — the game always teaches after an answer. `hint` shows only when
the tier has `hintsEnabled` and the answer was wrong.

## Boss

`moves[]` have fixed `damageToBoss` / `damageToPlayer` and an `isCorrect`
flag (correct = a good debugging habit). Battle math is pure subtraction —
no crits, no RNG. `unlocks` set the completion flags on victory.

## Topic manifest

```json
{
  "packId": "go-basics",
  "moduleId": "go-basics",
  "events": [
    { "id": "npc-mentor", "kind": "mentor", "mapTiledId": "gopher-village", "x": 544, "y": 320 },
    { "id": "npc-go-vars", "kind": "lesson", "mapTiledId": "gopher-village", "storyNodeId": "node-vars", "x": 160, "y": 384 }
  ]
}
```

Kinds: `mentor`, `lesson`, `boss-entrance`, `boss-exit`, `boss-encounter`,
`ambient-npc`, `ambient-animal`, `other`.

## Cross-reference validation (superRefine + harness)

- Every `difficultyTiers.*.bossId` exists in `bosses[]`.
- Every `difficultyTiers.*.puzzleIds[]` entry exists in `puzzles[]`.
- Every `storyNodes[].puzzleIdByTier.*` exists in `puzzles[]`.
- Every puzzle's `correctId` exists in its own `choices[]`.
- `easyMaxCorrect < mediumMaxCorrect`.
- Hub + boss map roles present; tiledIds unique.
- Story unlocks / prerequisites / boss unlocks / engineFlags ⊆ `variables[]`.
- Manifest event ids cover mentor + every `npcEventId`; coords in map bounds.
- No `Math.random` in core / topic / pack paths.
