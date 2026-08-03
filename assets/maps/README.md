# maps

Hub map for Go Basics: `src/tiled/gopher-village.tmx` (tiled id `gopher-village`).

`simplemap.tmx` is retained only as a legacy fixture for map validation and
save-migration coverage; runtime content must not spawn players there.

## Collision / walkable authoring

RPGJS builds movement blockers from each tileset tile's boolean `collision`
property (via `@rpgjs/tiledmap`). Tile object shapes are ignored for walking.

Source of truth for village layout: `npm run maps:generate`
(`scripts/generate-village-maps.mjs`). After layout edits, regenerate TMX,
then keep NPC pixel positions in `src/modules/go-basics/server.ts` on
**walkable** outdoor cells (door aprons, paths, plaza, pen interior via the
west gate). Do not place events on roof, wall, fence-post, well, or cave-mouth
tiles.

| Feature | BaseChip notes |
|---------|----------------|
| Paths / plaza / grass | tiles 0 / 4 / 7 — walkable |
| House walls | 368+ — blocked |
| Roofs | 560 / 561 / 563 / 568 / 569 / 571 — blocked |
| Fence posts | 176–179 — blocked (pen west gate at 29,21–22; plaza spine gate at 16–19,11) |
| Tree trunks | 16+ — blocked; canopy 8–15 walkable |
| Well / cave mouth | 226–227 / 138 / 146 — blocked |

Document additional topic maps here; keep playable TMX under `src/tiled/`.
