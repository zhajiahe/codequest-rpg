# CodeQuest visual direction

## North star

CodeQuest should read as a restrained 16-bit educational JRPG, not a
procedurally decorated demo map. Each screen needs one obvious landmark, one
clear route, and enough quiet ground for characters and interaction prompts to
remain legible.

The flagship reference is the complete `go-basics` journey:

1. Gopher Hamlet plaza and mentor hall
2. four lesson neighborhoods
3. the Nil Cave approach and teaching chambers
4. the NilPointer threshold and battle
5. the completion screen

Prompt Plaza must reuse the production system, not the Gopher Hamlet layout.

## Pixel and camera rules

- Runtime tile grid: 32 × 32 px.
- Source pixel art may be 16 × 16 or 32 × 32, but is scaled only by integer
  nearest-neighbor transforms.
- No smoothing, sub-pixel placement, fractional camera zoom, semi-transparent
  edge pixels, or resampled sprite sheets.
- Character feet define the event anchor. The feet must resolve to a walkable
  tile and may not share a tile with a blocking prop.
- Trees and buildings are split into below-player/collision and above-player
  artwork. Do not rely on tileset `z` metadata.
- Primary play is authored and reviewed at 1280 × 720. Also verify 1024 × 576
  and 1600 × 900 without changing the integer pixel scale.

## Composition rules

- Use a 60/30/10 density model: about 60% quiet traversable ground, 30%
  architecture/terrain masses, and at most 10% small props.
- Every settlement screen has no more than three visual landmarks.
- Props appear in clusters of one to three. Never distribute flowers,
  lanterns, trees, or signs on a regular loop or grid.
- Preserve at least a two-tile clear path on main routes and a one-tile clear
  apron around every interaction anchor.
- Use paths to connect destinations; do not use paths as background texture.
- Place ambient NPCs at activity zones, not uniformly across the map. A camera
  view should normally show two to four characters, including the player.
- Empty space is intentional. Add detail only when it improves navigation,
  world story, or topic identity.

## Flagship palette and silhouettes

- Grass and soil are low-contrast midtones; paths remain visible without
  becoming the brightest surface.
- Gold is reserved for quest state and key UI actions.
- Cyan is reserved for instructional emphasis.
- Red is reserved for danger, wrong answers, and boss damage.
- Gopher Hamlet uses warm timber, soft greens, terracotta roofs, rounded trees,
  and broad welcoming paths.
- Nil Cave uses cool slate, sparse teal highlights, hard silhouettes, pools of
  darkness, and warm threshold lights.
- Character silhouettes must remain readable against both grass and path.

## Hybrid asset policy

Use one cohesive, commercially usable base family for terrain, buildings, and
humanoid animation. Generate or commission only CodeQuest-specific accents:

- topic signs and emblems
- boss portraits and encounter motifs
- cave glyphs and lesson markers
- UI ornaments and achievement badges
- a small number of biome-specific props

Do not generate a complete tileset in one prompt. Produce one isolated family
at a time against this document and retain its prompt/source reference.

Every imported or generated asset must record:

- creator or generation method
- source URL or prompt reference
- license and attribution requirement
- native dimensions and intended grid
- palette family
- cleanup/review status

## Asset acceptance

An asset is runtime-ready only when it:

- has dimensions divisible by its declared frame size
- uses a hard alpha edge (alpha is 0 or 255)
- contains no fringe pixels from a matte/background
- has no duplicate or missing animation frames
- tiles seamlessly where declared tileable
- stays inside the approved palette unless explicitly exempted
- renders cleanly at 1×, 2×, and 3× nearest-neighbor scale
- has provenance in the asset manifest

## UI and motion

- Use one shared panel language: dark opaque surface, single gold keyline,
  Fredoka/system rounded type, and consistent spacing.
- Avoid full-screen text walls. Present one decision or feedback moment at a
  time.
- Motion communicates state: reveal, selection, hit, save, or completion.
  Ambient motion must stop under `prefers-reduced-motion`.
- Audio has three music contexts (settlement, cave, boss) and a compact cue
  set (move/confirm, correct, wrong, hit, victory, transition).

## Flagship sign-off

The vertical slice is approved only when:

- all spawns, warps, and NPC feet pass automated walkability checks
- no tree, roof, transparency, tile seam, or scaling artifact is visible
- village landmarks and the cave route are understandable without the HUD
- a complete keyboard-only run has no focus or dismissal trap
- save/continue and pack identity are explicit
- all boss/objective/completion strings come from the active content pack
- deterministic screenshots match approved baselines at supported viewports
- the full journey maintains the 60 FPS target on the development reference PC

