/**
 * Deterministic map generator for Gopher Village + Nil Cave.
 * Outputs base64-encoded TMX (same as the working simplemap.tmx) using Pipoya
 * BaseChip. Do NOT use CSV: @canvasengine/tiled's CSV decoder split() leaves
 * newlines glued to GIDs (NaN), which breaks map load further down the stack.
 *
 * Village authoring goal: a lived-in settlement — houses, paths, gardens,
 * pens, props, and canopy — not a sparse grassy island.
 *
 * ## Collision authoring (RPGJS / tiledmap)
 * Walkability comes from each tileset tile's boolean `collision` property
 * (`@rpgjs/tiledmap` builds `__tiled_collision__:*` hitboxes from it).
 * Objectgroup shapes on tiles are NOT used for movement blocking.
 *
 * Intended blockers (BaseChip):
 *   - Building walls (368+) and roofs (560/561/563/568/569/571) → collision
 *   - Fence posts (176–179) → collision (leave a 2-tile gate on the pen)
 *   - Tree trunks (16+) → collision; canopy (8–15) stays walkable under
 *   - Well (226–227), cave mouth (138/146) → collision
 * Ground grass/dirt/cobble (0/4/7) stay walkable. Place interactive NPCs on
 * door aprons / paths / pen interior — never on roof/wall/fence cells.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.join(__dirname, '..', 'src', 'tiled')
const rootDir = path.join(__dirname, '..')

/** BaseChip firstgid=1 → GID = tileId + 1. Use 0 for empty cells. */
const EMPTY = 0
const gid = (tileId) => tileId + 1

function blank(w, h, fill = EMPTY) {
  return Array.from({ length: h }, () => Array(w).fill(fill))
}

function stamp(layer, x, y, tiles /* rows of tileIds; use -1 to skip */) {
  for (let r = 0; r < tiles.length; r++) {
    for (let c = 0; c < tiles[r].length; c++) {
      const t = tiles[r][c]
      if (t == null || t < 0) continue
      const yy = y + r
      const xx = x + c
      if (yy < 0 || xx < 0 || yy >= layer.length || xx >= layer[0].length) continue
      layer[yy][xx] = gid(t)
    }
  }
}

function fillRect(layer, x, y, w, h, tileId) {
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      layer[y + r][x + c] = gid(tileId)
    }
  }
}

/** Wooden post-and-rail (BaseChip 176–191). */
function hFence(layer, x, y, len) {
  const row = [176]
  for (let i = 1; i < len - 1; i++) row.push(177)
  row.push(178)
  stamp(layer, x, y, [row])
}

function vFence(layer, x, y, len) {
  const col = []
  for (let i = 0; i < len; i++) col.push([179])
  stamp(layer, x, y, col)
}

function treeBright(layer, x, y) {
  stamp(layer, x, y, [
    [8, 9],
    [16, 17],
  ])
}

function treeDark(layer, x, y) {
  stamp(layer, x, y, [
    [10, 11],
    [18, 19],
  ])
}

function treeAutumn(layer, x, y) {
  stamp(layer, x, y, [
    [12, 13],
    [20, 21],
  ])
}

/** Axis-aligned rects: { x, y, w, h }. BaseChip trees are 2×2. */
function rectsOverlap(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
}

function expandRect(r, m) {
  return { x: r.x - m, y: r.y - m, w: r.w + m * 2, h: r.h + m * 2 }
}

function inBounds(r, mapW, mapH) {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= mapW && r.y + r.h <= mapH
}

/**
 * Place a 2×2 tree only when it stays clear of every building footprint
 * (margin tiles) and other reserved rects (paths/doors/pens).
 */
function tryTree(layer, x, y, kind, keepouts) {
  const tree = { x, y, w: 2, h: 2 }
  for (const k of keepouts) {
    if (rectsOverlap(tree, k)) return false
  }
  if (kind === 'b') treeBright(layer, x, y)
  else if (kind === 'd') treeDark(layer, x, y)
  else treeAutumn(layer, x, y)
  return true
}

/** 5-wide tudor cottage with terracotta roof + door */
function house(layer, x, y, doorCol = 2) {
  const roofTop = [561, 561, 561, 561, 561]
  const roofMid = [569, 569, 569, 569, 569]
  const wallTop = [368, 369, 370, 371, 372]
  const wallMid = [376, 377, 378, 379, 380]
  const wallBot = [392, 393, 394, 395, 396]
  wallMid[doorCol] = 375
  wallBot[doorCol] = 383
  stamp(layer, x, y, [roofTop, roofMid, wallTop, wallMid, wallBot])
}

/** Slightly different cottage — grey roof variant */
function houseGrey(layer, x, y, doorCol = 2) {
  const roofTop = [560, 560, 560, 560, 560]
  const roofMid = [568, 568, 568, 568, 568]
  const wallTop = [368, 369, 370, 371, 372]
  const wallMid = [376, 377, 378, 379, 380]
  const wallBot = [392, 393, 394, 395, 396]
  wallMid[doorCol] = 375
  wallBot[doorCol] = 383
  stamp(layer, x, y, [roofTop, roofMid, wallTop, wallMid, wallBot])
}

/** Wider brick-base hall (mentor hall) */
function hall(layer, x, y) {
  stamp(layer, x, y, [
    [563, 563, 563, 563, 563, 563, 563],
    [571, 571, 571, 571, 571, 571, 571],
    [384, 385, 386, 387, 388, 389, 384],
    [392, 393, 394, 391, 396, 397, 392],
    [392, 393, 394, 399, 396, 397, 392],
  ])
}

/** Compact shed / barn (3 wide) */
function shed(layer, x, y) {
  stamp(layer, x, y, [
    [561, 561, 561],
    [569, 569, 569],
    [376, 375, 380],
    [392, 383, 396],
  ])
}

/** Garden bed: dirt under real crop tiles (156–167: sprouts, wheat, veg, pumpkin). */
function gardenPlot(ground, decor, x, y, w, h) {
  fillRect(ground, x, y, w, h, 4)
  const crops = [156, 157, 158, 159, 165, 166, 167, 157]
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      stamp(decor, x + c, y + r, [[crops[(r * 3 + c) % crops.length]]])
    }
  }
}

/** Pack layer rows into Tiled base64 (little-endian uint32 GIDs). */
function toBase64(layer) {
  const flat = layer.flat()
  const buf = Buffer.alloc(flat.length * 4)
  for (let i = 0; i < flat.length; i++) {
    buf.writeUInt32LE(flat[i] >>> 0, i * 4)
  }
  return buf.toString('base64')
}

function writeTmx(fileName, width, height, layers, objects) {
  const layerXml = layers
    .map(
      (L, i) => ` <layer id="${i + 1}" name="${L.name}" width="${width}" height="${height}"${L.visible === false ? ' visible="0"' : ''}>
  <data encoding="base64">
   ${toBase64(L.data)}
  </data>
 </layer>`
    )
    .join('\n')

  const objXml = objects
    .map(
      (o) =>
        `  <object id="${o.id}" name="${o.name}"${o.class ? ` class="${o.class}"` : ''} x="${o.x}" y="${o.y}">\n   <point/>\n  </object>`
    )
    .join('\n')

  // Match simplemap tileset list so RPGJS/canvasengine resolve the same way.
  const nextObjectId = Math.max(0, ...objects.map((o) => o.id)) + 1
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.9" tiledversion="1.9.2" orientation="orthogonal" renderorder="right-down" width="${width}" height="${height}" tilewidth="32" tileheight="32" infinite="0" nextlayerid="${layers.length + 2}" nextobjectid="${nextObjectId}">
 <tileset firstgid="1" source="[Base]BaseChip_pipo.tsx"/>
 <tileset firstgid="1001" source="[A]Water_pipo.tsx"/>
 <tileset firstgid="4073" source="[A]Dirt_pipo.tsx"/>
 <tileset firstgid="4409" source="[A]Flower_pipo.tsx"/>
${layerXml}
 <objectgroup id="${layers.length + 1}" name="Object Layer 1">
${objXml}
 </objectgroup>
</map>
`
  const out = path.join(outDir, fileName)
  fs.writeFileSync(out, xml)
  console.log('wrote', out)
}

function manifestAnchors(mapTiledId, firstId = 10) {
  const packsDir = path.join(rootDir, 'packages', 'content', 'packs')
  if (!fs.existsSync(packsDir)) return []
  const anchors = []
  for (const packId of fs.readdirSync(packsDir)) {
    const manifestPath = path.join(packsDir, packId, 'manifest.json')
    if (!fs.existsSync(manifestPath)) continue
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    for (const event of manifest.events ?? []) {
      if (
        event.mapTiledId === mapTiledId &&
        Number.isFinite(event.x) &&
        Number.isFinite(event.y)
      ) {
        anchors.push({
          id: firstId + anchors.length,
          name: event.id,
          class: 'event-anchor',
          x: event.x,
          y: event.y,
        })
      }
    }
  }
  return anchors
}

// ---------- Gopher Village (36x28) — lived-in settlement ----------
{
  const W = 36
  const H = 28
  const ground = blank(W, H, gid(0)) // grass
  const groundDetail = blank(W, H, EMPTY)
  const belowPlayer = blank(W, H, EMPTY)
  const collision = blank(W, H, EMPTY)
  const abovePlayer = blank(W, H, EMPTY)

  // Building footprints (tile coords). Door pads kept clear of trees/props.
  // Hall 7×5, cottages 5×5, sheds 3×4.
  // SE cottage sits north of the livestock pen so fences never overwrite walls.
  const buildings = [
    { name: 'hall', x: 14, y: 2, w: 7, h: 5 },
    { name: 'nw-a', x: 3, y: 5, w: 5, h: 5 },
    { name: 'nw-b', x: 9, y: 4, w: 5, h: 5 },
    { name: 'ne-a', x: 24, y: 4, w: 5, h: 5 },
    { name: 'ne-b', x: 29, y: 5, w: 5, h: 5 },
    { name: 'sw', x: 3, y: 16, w: 5, h: 5 },
    { name: 'se', x: 28, y: 13, w: 5, h: 5 },
    { name: 'shed-mkt', x: 22, y: 15, w: 3, h: 4 },
    { name: 'shed-pen', x: 32, y: 10, w: 3, h: 4 },
  ]
  // Generous no-tree clearance (trees are 2×2). Buildings stamp AFTER trees.
  const TREE_MARGIN = 2
  const treeKeepouts = [
    ...buildings.map((b) => expandRect(b, TREE_MARGIN)),
    // Door approaches / plaza / pen interior
    { x: 15, y: 7, w: 5, h: 2 }, // hall steps
    { x: 4, y: 10, w: 3, h: 2 }, // nw-a door
    { x: 10, y: 9, w: 3, h: 2 }, // nw-b door
    { x: 25, y: 9, w: 3, h: 2 }, // ne-a door
    { x: 29, y: 10, w: 3, h: 2 }, // ne-b door
    { x: 4, y: 21, w: 3, h: 2 }, // sw door
    { x: 29, y: 18, w: 3, h: 1 }, // se door (apron only; pen fence owns y=19)
    { x: 22, y: 19, w: 3, h: 2 }, // market shed door
    { x: 15, y: 12, w: 6, h: 5 }, // plaza
    { x: 29, y: 19, w: 6, h: 6 }, // livestock pen
    { x: 16, y: 24, w: 4, h: 3 }, // cave mouth
  ]

  // --- Paths & plaza (dirt tile 4, cobble 7) ---
  fillRect(ground, 16, 6, 4, 16, 4) // north–south spine
  fillRect(ground, 4, 13, 28, 3, 4) // east–west main street
  fillRect(ground, 8, 8, 3, 6, 4) // lane to NW cottages
  fillRect(ground, 25, 8, 3, 6, 4) // lane to NE cottages
  fillRect(ground, 8, 16, 3, 5, 4) // lane to SW
  fillRect(ground, 25, 16, 3, 4, 4) // lane to SE / pen
  fillRect(ground, 16, 22, 4, 5, 4) // road to cave
  fillRect(ground, 15, 12, 6, 5, 7) // cobble plaza around well
  fillRect(ground, 2, 20, 5, 4, 4) // farm yard
  fillRect(ground, 29, 20, 5, 4, 4) // livestock yard
  // Door aprons (readable entrances — 2 tiles south of house bottoms)
  fillRect(ground, 5, 10, 1, 3, 4) // nw-a
  fillRect(ground, 11, 9, 1, 4, 4) // nw-b
  fillRect(ground, 26, 9, 1, 4, 4) // ne-a
  fillRect(ground, 30, 10, 1, 3, 4) // ne-b
  fillRect(ground, 5, 21, 1, 2, 4) // sw
  fillRect(ground, 30, 18, 1, 1, 4) // se (y=19 is pen fence — do not stamp apron there)
  fillRect(ground, 17, 7, 2, 2, 4) // hall steps
  fillRect(ground, 23, 19, 1, 2, 4) // market shed apron

  // --- Perimeter trees FIRST (buildings stamp later and win ties) ---
  const trees = [
    // North fringe
    [0, 0, 'b'],
    [3, 0, 'd'],
    [33, 0, 'a'],
    // West fringe
    [0, 8, 'a'],
    [0, 13, 'b'],
    [0, 22, 'd'],
    // East fringe
    [34, 8, 'b'],
    [34, 17, 'a'],
    [34, 22, 'd'],
    // South fringe
    [2, 25, 'a'],
    [6, 25, 'd'],
    [10, 25, 'b'],
    [20, 25, 'a'],
    [24, 25, 'd'],
    [31, 25, 'b'],
  ]
  const placedTrees = []
  for (const [x, y, k] of trees) {
    const candidate = { x, y, w: 2, h: 2 }
    if (!inBounds(candidate, W, H)) continue
    if (tryTree(abovePlayer, x, y, k, treeKeepouts)) {
      placedTrees.push(candidate)
      treeKeepouts.push(candidate) // avoid stacking canopies
    }
  }

  // --- Buildings (after trees so roofs/walls are never overwritten) ---
  hall(belowPlayer, 14, 2) // mentor hall (north)
  house(belowPlayer, 3, 5, 2) // NW cottage A
  houseGrey(belowPlayer, 9, 4, 2) // NW cottage B (closer to road)
  house(belowPlayer, 24, 4, 2) // NE cottage A
  houseGrey(belowPlayer, 29, 5, 1) // NE cottage B
  house(belowPlayer, 3, 16, 2) // SW cottage
  houseGrey(belowPlayer, 28, 13, 2) // SE cottage (north of pen)
  shed(belowPlayer, 22, 15) // market shed east of plaza
  shed(belowPlayer, 32, 10) // toolshed by pen

  // --- Well + plaza props (off building footprints / doorways) ---
  // Well sits beside the N–S spine (not on it) so the hall stays reachable.
  stamp(belowPlayer, 15, 13, [[226, 227]]) // well (west of spine x16–19)
  stamp(belowPlayer, 19, 14, [[228]]) // bucket
  stamp(belowPlayer, 13, 10, [
    [230, 231],
    [238, 239],
  ]) // notice board (south of nw-b, on path edge)
  stamp(belowPlayer, 23, 14, [[229]]) // signpost (east of plaza, not on shed)
  // Low fence north of plaza — leave spine gate (x16–19) so hall stays reachable
  stamp(belowPlayer, 15, 11, [[176]])
  stamp(belowPlayer, 20, 11, [[178]])

  // --- Gardens (west farm) ---
  gardenPlot(ground, groundDetail, 2, 21, 3, 3)
  stamp(belowPlayer, 6, 21, [[155]]) // scarecrow

  // --- Livestock pen (east) — wooden fences + feed; live fauna = animal-* events ---
  // Fences use BaseChip 176–179 (collision=true). Leave a west gate so the
  // player can enter the walkable yard without walking through posts.
  hFence(belowPlayer, 29, 19, 6)
  hFence(belowPlayer, 29, 24, 6)
  stamp(belowPlayer, 29, 20, [[179]]) // west post (north of gate)
  stamp(belowPlayer, 29, 23, [[179]]) // west post (south of gate)
  vFence(belowPlayer, 34, 20, 4)
  stamp(groundDetail, 30, 21, [[156, 157]])
  stamp(groundDetail, 32, 22, [[158, 159]])
  stamp(belowPlayer, 31, 23, [[229]]) // feed / sign

  // --- Rope yard near SW house (east of cottage, not on walls) ---
  stamp(belowPlayer, 9, 18, [[246, 247, 246]])

  // --- Flowers & berry bushes along streets (never on buildings / doors) ---
  const flowers = [
    [7, 12, 172],
    [20, 18, 174],
    [5, 15, 52],
    [17, 20, 173],
    [21, 21, 41],
  ]
  for (const [x, y, t] of flowers) {
    const cell = { x, y, w: 1, h: 1 }
    if (buildings.some((b) => rectsOverlap(cell, b))) continue
    stamp(groundDetail, x, y, [[t]])
  }

  // bushes — keep off walls / doors
  stamp(belowPlayer, 12, 11, [[32]])
  stamp(belowPlayer, 26, 19, [[33]])

  // --- Cave mouth (south road) ---
  stamp(belowPlayer, 17, 24, [
    [138],
    [146],
  ])

  // mushrooms / logs for edge flavor (clear of buildings)
  stamp(belowPlayer, 1, 10, [[56]])
  stamp(belowPlayer, 34, 18, [[57]])
  for (const [lx, ly] of [[14, 14], [22, 14], [18, 11]]) {
    stamp(belowPlayer, lx, ly, [[152]])
  }

  if (placedTrees.length < 8) {
    console.warn('village tree count low:', placedTrees.length, '(expected ≥8 with clearance)')
  }

  writeTmx(
    'gopher-village.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'GroundDetail', data: groundDetail },
      { name: 'BelowPlayer', data: belowPlayer },
      { name: 'Collision', data: collision, visible: false },
      { name: 'AbovePlayer', data: abovePlayer },
    ],
    [
      // Plaza spawn — keep pack.json / server coords in sync (tile 18,15 → 576,496)
      { id: 1, name: 'start', class: 'start', x: 18 * 32 + 16, y: 15 * 32 + 16 },
      ...manifestAnchors('gopher-village'),
    ]
  )
}

// ---------- Nil Cave (36x36) ----------
// Same width as gopher-village; taller so the camera around mouth spawn
// (576,704) never shows black past the south edge of a short map.
{
  const W = 36
  const H = 36
  const ground = blank(W, H, gid(116)) // rocky floor everywhere
  const groundDetail = blank(W, H, EMPTY)
  const belowPlayer = blank(W, H, gid(128))
  const collision = blank(W, H, EMPTY)
  const abovePlayer = blank(W, H, EMPTY)

  // A compact sequence of connected chambers: threshold, teaching alcoves,
  // central crossing, and a deeper room. Quiet floor space preserves combat
  // and prompt readability.
  const playable = (x, y) =>
    (x >= 12 && x <= 24 && y >= 16 && y <= 24) ||
    (x >= 8 && x <= 27 && y >= 20 && y <= 23) ||
    (x >= 17 && x <= 19 && y >= 24 && y <= 29) ||
    (x >= 12 && x <= 24 && y >= 28 && y <= 33)

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (playable(x, y)) belowPlayer[y][x] = EMPTY
    }
  }

  // Mouth opening in the north wall
  belowPlayer[15][17] = EMPTY
  belowPlayer[15][18] = EMPTY
  stamp(abovePlayer, 17, 15, [
    [138, 138],
    [146, 146],
  ])

  // Sparse landmark clusters. All event anchors retain a clear one-tile apron.
  stamp(belowPlayer, 14, 19, [
    [64, 65],
    [111, 64],
  ])
  stamp(belowPlayer, 9, 21, [[133]])
  stamp(belowPlayer, 26, 22, [[133]])
  stamp(groundDetail, 17, 25, [[64]])
  stamp(groundDetail, 19, 27, [[65]])
  stamp(belowPlayer, 13, 31, [[133]])
  stamp(belowPlayer, 23, 30, [[133]])
  // Warm threshold markers create a readable boss/return axis.
  stamp(belowPlayer, 16, 19, [[152]])
  stamp(belowPlayer, 20, 19, [[152]])

  writeTmx(
    'nil-cave.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'GroundDetail', data: groundDetail },
      { name: 'BelowPlayer', data: belowPlayer },
      { name: 'Collision', data: collision, visible: false },
      { name: 'AbovePlayer', data: abovePlayer },
    ],
    [
      // Match village cave-mouth pixels so leaked transfer coords are valid.
      { id: 1, name: 'start', class: 'start', x: 18 * 32, y: 22 * 32 },
      ...manifestAnchors('nil-cave'),
    ]
  )
}

// ---------- Prompt Plaza (36x28) ----------
// A distinct, more geometric civic square. It reuses the approved primitives
// and layer contract without copying Gopher Hamlet's composition.
{
  const W = 36
  const H = 28
  const ground = blank(W, H, gid(0))
  const groundDetail = blank(W, H, EMPTY)
  const belowPlayer = blank(W, H, EMPTY)
  const collision = blank(W, H, EMPTY)
  const abovePlayer = blank(W, H, EMPTY)

  // Wide processional axes and a compact central forum.
  fillRect(ground, 0, 14, W, 3, 4)
  fillRect(ground, 16, 0, 5, H, 4)
  fillRect(ground, 12, 10, 13, 10, 7)
  fillRect(ground, 3, 11, 8, 3, 4)
  fillRect(ground, 26, 11, 7, 3, 4)
  fillRect(ground, 3, 19, 6, 5, 4)
  fillRect(ground, 28, 17, 6, 5, 4)

  // Civic archive west, workshop east, smaller row houses south.
  hall(belowPlayer, 9, 3)
  houseGrey(belowPlayer, 24, 3, 2)
  houseGrey(belowPlayer, 29, 5, 1)
  house(belowPlayer, 2, 16, 2)
  houseGrey(belowPlayer, 28, 12, 2)
  shed(belowPlayer, 7, 18)
  shed(belowPlayer, 24, 19)

  // Forum: four corner nodes around an open interaction floor.
  for (const [x, y] of [[13, 11], [23, 11], [13, 18], [23, 18]]) {
    stamp(belowPlayer, x, y, [[152]])
  }
  stamp(belowPlayer, 18, 14, [[226, 227]])
  stamp(belowPlayer, 11, 14, [[230, 231], [238, 239]])
  stamp(belowPlayer, 25, 15, [[224]])

  // Sparse, asymmetrical coastal edge planting.
  const keepouts = [
    { x: 7, y: 1, w: 24, h: 23 },
    { x: 0, y: 13, w: W, h: 5 },
  ]
  for (const [x, y, kind] of [
    [1, 1, 'a'], [4, 3, 'd'], [32, 1, 'a'],
    [0, 23, 'd'], [10, 24, 'a'], [25, 24, 'd'], [33, 23, 'a'],
  ]) {
    tryTree(abovePlayer, x, y, kind, keepouts)
  }

  // Topic accents: bounded “prompt cards” and a guarded tool yard.
  stamp(belowPlayer, 3, 12, [[246, 247, 246]])
  hFence(belowPlayer, 28, 22, 6)
  stamp(belowPlayer, 28, 23, [[179]])
  stamp(belowPlayer, 33, 23, [[179]])
  stamp(groundDetail, 30, 23, [[156, 157]])
  for (const [x, y, tile] of [[8, 14, 40], [27, 14, 41], [15, 21, 172], [22, 22, 173]]) {
    stamp(groundDetail, x, y, [[tile]])
  }

  stamp(belowPlayer, 17, 24, [[138], [146]])

  writeTmx(
    'agentic-hub.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'GroundDetail', data: groundDetail },
      { name: 'BelowPlayer', data: belowPlayer },
      { name: 'Collision', data: collision, visible: false },
      { name: 'AbovePlayer', data: abovePlayer },
    ],
    [
      { id: 1, name: 'start', class: 'start', x: 18 * 32 + 16, y: 15 * 32 + 16 },
      ...manifestAnchors('agentic-hub'),
    ]
  )
}

// ---------- Cave of Misuse (36x36) ----------
// A cross-shaped control chamber, visually and spatially distinct from Nil Cave.
{
  const W = 36
  const H = 36
  const ground = blank(W, H, gid(116))
  const groundDetail = blank(W, H, EMPTY)
  const belowPlayer = blank(W, H, gid(128))
  const collision = blank(W, H, EMPTY)
  const abovePlayer = blank(W, H, EMPTY)
  const playable = (x, y) =>
    (x >= 13 && x <= 23 && y >= 15 && y <= 31) ||
    (x >= 8 && x <= 28 && y >= 19 && y <= 23) ||
    (x >= 10 && x <= 26 && y >= 27 && y <= 33)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (playable(x, y)) belowPlayer[y][x] = EMPTY
    }
  }
  stamp(abovePlayer, 17, 14, [[138, 138], [146, 146]])
  // Four “tool nodes” frame the crossing; the center and event anchors stay clear.
  for (const [x, y] of [[10, 20], [26, 20], [14, 28], [22, 28]]) {
    stamp(belowPlayer, x, y, [[133]])
  }
  for (const [x, y] of [[15, 18], [21, 18], [15, 24], [21, 24]]) {
    stamp(belowPlayer, x, y, [[152]])
  }
  stamp(groundDetail, 17, 26, [[64]])
  stamp(groundDetail, 19, 30, [[65]])

  writeTmx(
    'agentic-boss.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'GroundDetail', data: groundDetail },
      { name: 'BelowPlayer', data: belowPlayer },
      { name: 'Collision', data: collision, visible: false },
      { name: 'AbovePlayer', data: abovePlayer },
    ],
    [
      { id: 1, name: 'start', class: 'start', x: 18 * 32, y: 22 * 32 },
      ...manifestAnchors('agentic-boss'),
    ]
  )
}

// ---------- Route 1: meadow path (30×20) — wind ----------
{
  const W = 30
  const H = 20
  const ground = blank(W, H, gid(0))
  const decor = blank(W, H, EMPTY)

  // Dirt path east–west through the middle
  fillRect(ground, 0, 8, W, 4, 4)
  fillRect(ground, 0, 9, W, 2, 7) // cobble center

  // Flower meadows + trees along edges (JRPG route vibes)
  for (let x = 1; x < W - 2; x += 3) {
    if (x % 6 === 1) treeBright(decor, x, 2)
    else treeDark(decor, x, 13)
    stamp(decor, x + 1, 6, [[40]])
    stamp(decor, x, 12, [[41]])
  }
  // Signposts at ends
  stamp(decor, 1, 10, [[224]])
  stamp(decor, 28, 10, [[224]])
  // Lanterns / posts along path
  for (const x of [5, 12, 18, 24]) {
    stamp(decor, x, 7, [[152]])
    stamp(decor, x, 12, [[152]])
  }

  writeTmx(
    'world-route-1.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'Decor', data: decor },
    ],
    [
      { id: 1, name: 'start', class: 'start', x: 5 * 32, y: 10 * 32 },
      { id: 2, name: 'west', class: 'start', x: 2 * 32, y: 10 * 32 },
      { id: 3, name: 'east', class: 'start', x: 27 * 32, y: 10 * 32 },
    ]
  )
}

// ---------- Route 2: alpine approach (30×20) — snow ----------
{
  const W = 30
  const H = 20
  const ground = blank(W, H, gid(0))
  const decor = blank(W, H, EMPTY)

  // North–south mountain path
  fillRect(ground, 12, 0, 6, H, 4)
  fillRect(ground, 13, 0, 4, H, 7)

  // Rocky / autumn trees for alpine feel
  for (let y = 1; y < H - 3; y += 4) {
    treeAutumn(decor, 3, y)
    treeDark(decor, 24, y)
    stamp(decor, 10, y + 1, [[64]])
    stamp(decor, 19, y + 1, [[65]])
  }
  stamp(decor, 14, 2, [[224]])
  stamp(decor, 14, 17, [[224]])
  for (const y of [4, 9, 14]) {
    stamp(decor, 11, y, [[152]])
    stamp(decor, 18, y, [[152]])
  }

  writeTmx(
    'world-route-2.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'Decor', data: decor },
    ],
    [
      { id: 1, name: 'start', class: 'start', x: 15 * 32, y: 15 * 32 },
      { id: 2, name: 'south', class: 'start', x: 15 * 32, y: 17 * 32 },
      { id: 3, name: 'north', class: 'start', x: 15 * 32, y: 2 * 32 },
    ]
  )
}

// ---------- Null Peak approach (25×20) — snow overlook ----------
{
  const W = 25
  const H = 20
  const ground = blank(W, H, gid(0))
  const decor = blank(W, H, EMPTY)

  fillRect(ground, 8, 4, 9, 12, 4)
  fillRect(ground, 10, 6, 5, 8, 7)

  // Cliff rocks
  for (let x = 0; x < W; x++) {
    decor[0][x] = gid(128)
    decor[H - 1][x] = gid(129)
  }
  for (let y = 0; y < H; y++) {
    decor[y][0] = gid(136)
    decor[y][W - 1] = gid(137)
  }
  // Opening south
  for (let x = 10; x <= 14; x++) {
    decor[H - 1][x] = EMPTY
  }
  treeAutumn(decor, 3, 5)
  treeAutumn(decor, 20, 8)
  stamp(decor, 12, 5, [[224]])
  stamp(decor, 11, 10, [[133]])
  stamp(decor, 14, 12, [[133]])

  writeTmx(
    'world-null-peak.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'Decor', data: decor },
    ],
    [{ id: 1, name: 'start', class: 'start', x: 12 * 32 + 16, y: 12 * 32 }]
  )
}

// ---------- Sakura Village (36×28) — Japanese N5 Phase 1 prototype ----------
{
  const W = 36
  const H = 28
  const ground = blank(W, H, gid(0))
  const groundDetail = blank(W, H, EMPTY)
  const belowPlayer = blank(W, H, EMPTY)
  const collision = blank(W, H, EMPTY)
  const abovePlayer = blank(W, H, EMPTY)

  // Three landmark buildings matching the village compass clues:
  // North: Hanako's cottage, East: Sato's market shop, West: Kenji's tea house
  const buildings = [
    { name: 'hanako-house', x: 15, y: 4, w: 5, h: 5 },
    { name: 'sato-shop', x: 25, y: 8, w: 5, h: 5 },
    { name: 'kenji-teahouse', x: 6, y: 8, w: 5, h: 5 },
  ]

  // Main cobblestone crossroad + entrance plaza
  fillRect(ground, 16, 9, 4, 16, 4)
  fillRect(ground, 17, 9, 2, 15, 7)
  fillRect(ground, 7, 14, 23, 3, 4)
  fillRect(ground, 8, 15, 21, 1, 7)
  fillRect(ground, 14, 19, 8, 5, 4)
  fillRect(ground, 15, 20, 6, 3, 7)

  // Door aprons for each building
  fillRect(ground, 16, 9, 4, 2, 7) // Hanako north apron
  fillRect(ground, 25, 13, 5, 3, 7) // Sato east shop apron
  fillRect(ground, 6, 13, 5, 3, 7) // Kenji west tea apron

  // Place cottages on collision layer
  for (const b of buildings) {
    house(collision, b.x, b.y, 2)
  }

  // Entrance wooden signpost next to obj-sakura-notice at (15, 20)
  stamp(collision, 14, 20, [[224]])

  // Walkable flower patches framing the cottages and plaza
  for (const [fx, fy] of [
    [13, 10],
    [14, 11],
    [21, 10],
    [22, 11],
    [10, 18],
    [11, 19],
    [24, 18],
    [25, 19],
    [13, 23],
    [22, 23],
  ]) {
    stamp(groundDetail, fx, fy, [[40]])
  }

  // Keepouts for trees: buildings + roads + plaza + NPC/animal clear zones
  const keepouts = [
    ...buildings.map((b) => expandRect(b, 2)),
    { x: 14, y: 8, w: 8, h: 18 }, // north-south road & plaza
    { x: 5, y: 12, w: 27, h: 6 }, // east-west road & aprons
    { x: 11, y: 17, w: 4, h: 3 }, // cat clearing
    { x: 22, y: 17, w: 4, h: 3 }, // dog clearing
  ]

  // Sakura / warm autumn + bright trees around village perimeter
  const treeCandidates = [
    [2, 2, 'a'], [5, 2, 'b'], [8, 2, 'a'], [11, 2, 'a'],
    [22, 2, 'a'], [25, 2, 'b'], [28, 2, 'a'], [31, 2, 'a'],
    [2, 6, 'a'], [2, 10, 'b'], [2, 18, 'a'], [2, 22, 'a'], [5, 23, 'b'],
    [9, 22, 'a'], [31, 6, 'b'], [31, 10, 'a'], [31, 18, 'a'],
    [31, 22, 'b'], [27, 22, 'a'], [24, 23, 'a'],
  ]
  for (const [tx, ty, kind] of treeCandidates) {
    if (inBounds({ x: tx, y: ty, w: 2, h: 2 }, W, H)) {
      tryTree(collision, tx, ty, kind, keepouts)
    }
  }

  writeTmx(
    'sakura-village.tmx',
    W,
    H,
    [
      { name: 'Ground', data: ground },
      { name: 'GroundDetail', data: groundDetail },
      { name: 'BelowPlayer', data: belowPlayer },
      { name: 'Collision', data: collision },
      { name: 'AbovePlayer', data: abovePlayer },
    ],
    [
      { id: 1, name: 'start', class: 'start', x: 18 * 32, y: 22 * 32 },
      ...manifestAnchors('sakura-village'),
    ]
  )
}

console.log('Generated: gopher-village, nil-cave, agentic-hub/boss, world-route-1/2, world-null-peak, sakura-village')

