/**
 * topic:new — scaffold a new topic pack + module + manifest from templates.
 * Usage: npm run topic:new -- <pack-id>
 * Never overwrites existing files.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

const packId = (process.argv[2] || '').trim()
if (!packId || !/^[a-z][a-z0-9-]*$/.test(packId)) {
  console.error('Usage: npm run topic:new -- <pack-id>')
  console.error('  pack-id must be kebab-case (e.g. python-basics)')
  process.exit(1)
}

const topicTitle = packId
  .split('-')
  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  .join(' ')

const packDir = path.join(root, 'packages', 'content', 'packs', packId)
const moduleDir = path.join(root, 'src', 'modules', packId)
const skeletonPath = path.join(
  root,
  'packages',
  'content',
  'templates',
  'pack.skeleton.json'
)

const files = []

function plan(rel, contents) {
  const full = path.join(root, rel)
  if (fs.existsSync(full)) {
    console.error(`REFUSE: already exists — ${rel}`)
    process.exit(1)
  }
  files.push({ full, rel, contents })
}

const skeleton = JSON.parse(fs.readFileSync(skeletonPath, 'utf8'))
skeleton.id = packId
skeleton.topic = topicTitle
skeleton.maps = [
  {
    id: 'hub',
    tiledId: `${packId}-hub`,
    role: 'hub',
    spawn: { x: 320, y: 320 },
    widthPx: 640,
    heightPx: 640,
  },
  {
    id: 'boss',
    tiledId: `${packId}-boss`,
    role: 'boss',
    spawn: { x: 320, y: 320 },
    widthPx: 640,
    heightPx: 640,
  },
]
skeleton.engineFlags = {
  difficulty: 'cq_difficulty',
  placementCorrect: 'cq_placement_correct',
  topicComplete: 'cq_topic_complete',
  bossBeaten: 'cq_beat_boss',
}
skeleton.player = { name: 'Learner', graphic: 'hero' }
skeleton.save = { schemaVersion: 1, legacyMapIds: [] }
skeleton.copy = {
  hubName: `${topicTitle} Hub`,
  bossMapName: `${topicTitle} Arena`,
  mentorTitle: 'the Mentor',
  bossName: 'the Bug',
  placementIntro:
    'Learn {{topic}} from the villagers, then face {{bossName}}. Move with arrow keys; talk with Space or Enter.',
  placementAfter:
    'Explore {{hubName}}. When all lessons are done, enter the boss map!',
  placementObjective: 'Talk to {{mentorTitle}} (placement quiz)',
  bossObjective: 'Enter {{bossMapName}} and defeat {{bossName}}',
  mentorWelcome: [
    'Welcome to {{hubName}}! Master {{topic}} to defeat {{bossName}}.',
    'First, let me gauge what you already know.',
  ],
  mentorComplete: 'You saved {{hubName}}!',
  mentorReadyForBoss: 'All lessons mastered! The boss map awaits.',
  caveArrivalTitle: '{{bossMapName}}',
  caveArrivalBody: '{{bossName}} waits deeper in — or turn back to {{hubName}}.',
  caveLeaveLabel: 'Leave',
  caveStayLabel: 'Search for {{bossName}}',
  caveEnterPrompt: 'Enter',
  caveEnterBlocked: 'Finish every lesson before you enter.',
  caveEnterConfirm: 'You step into {{bossMapName}}.',
  completeBody: '{{hubName}} is safe. Refresh to replay from your save.',
  completeButton: 'Continue',
  lessonNeedMentor: '{{mentorTitle}} must assess you first.',
  lessonAlreadyDone: '"{{title}}" — already mastered. Onward!',
  lessonLocked: 'Finish the earlier lessons first.',
  bossSealedNeedMentor: 'A sealed path. Talk to {{mentorTitle}} first.',
  bossAlreadyBeaten: 'The arena is quiet now.',
  bossSealedNeedLessons: 'Master every lesson before challenging the boss.',
}
skeleton.variables = [
  { name: 'cq_difficulty', description: 'Placement tier' },
  { name: 'cq_placement_correct', description: 'Placement score' },
  { name: 'cq_node_1_done', description: 'Completed first lesson (fill remaining)' },
  { name: 'cq_beat_boss', description: 'Defeated the boss' },
  { name: 'cq_topic_complete', description: 'Finished the pack' },
]
skeleton.bosses = skeleton.bosses?.length
  ? skeleton.bosses.map((b) => ({
      ...b,
      unlocks: ['cq_beat_boss', 'cq_topic_complete'],
    }))
  : skeleton.bosses

plan(
  `packages/content/packs/${packId}/pack.json`,
  JSON.stringify(skeleton, null, 2) + '\n'
)

plan(
  `packages/content/packs/${packId}/manifest.json`,
  JSON.stringify(
    {
      packId,
      moduleId: packId,
      events: [
        {
          id: 'npc-mentor',
          kind: 'mentor',
          mapTiledId: `${packId}-hub`,
          x: 320,
          y: 256,
        },
        {
          id: 'npc-node-1',
          kind: 'lesson',
          mapTiledId: `${packId}-hub`,
          storyNodeId: 'node-1',
          x: 192,
          y: 320,
        },
        {
          id: 'npc-boss-entrance',
          kind: 'boss-entrance',
          mapTiledId: `${packId}-hub`,
          x: 320,
          y: 480,
        },
        {
          id: 'npc-boss-exit',
          kind: 'boss-exit',
          mapTiledId: `${packId}-boss`,
          x: 320,
          y: 256,
        },
        {
          id: 'npc-boss',
          kind: 'boss-encounter',
          mapTiledId: `${packId}-boss`,
          x: 384,
          y: 320,
        },
      ],
    },
    null,
    2
  ) + '\n'
)

plan(
  `src/modules/${packId}/index.ts`,
  `import { createModule } from '@rpgjs/common'
import server from './server'

export function provide${toPascal(packId)}() {
  return createModule('${packId}', [
    {
      server,
    },
  ])
}
`
)

plan(
  `src/modules/${packId}/events.ts`,
  `/**
 * ${packId} event bindings — thin re-exports of harness factories.
 */
export {
  createMentorEvent as MentorNpc,
  createLessonEvent as LessonNpc,
  createBossEntranceEvent as BossEntrance,
  createBossExitEvent as BossExit,
  createBossEncounterEvent as BossEncounter,
  createAmbientNpcEvent as AmbientVillager,
  createAmbientAnimalEvent as AmbientAnimal,
} from '../codequest-core/events'
`
)

plan(
  `src/modules/${packId}/server.ts`,
  `import { defineModule } from '@rpgjs/common'
import { RpgServer } from '@rpgjs/server'
import {
  MentorNpc,
  LessonNpc,
  BossEntrance,
  BossExit,
  BossEncounter,
} from './events'

/**
 * ${packId} topic module — place/bind events only.
 * Fill pack.json + add Tiled maps under src/tiled/, then expand this list
 * to match packages/content/packs/${packId}/manifest.json.
 */
export default defineModule<RpgServer>({
  maps: [
    {
      id: '${packId}-hub',
      events: [
        { id: 'npc-mentor', x: 320, y: 256, event: MentorNpc() },
        { id: 'npc-node-1', x: 192, y: 320, event: LessonNpc('node-1') },
        { id: 'npc-boss-entrance', x: 320, y: 480, event: BossEntrance() },
      ],
    },
    {
      id: '${packId}-boss',
      events: [
        { id: 'npc-boss-exit', x: 320, y: 256, event: BossExit() },
        { id: 'npc-boss', x: 384, y: 320, event: BossEncounter() },
      ],
    },
  ],
})
`
)

plan(
  `src/modules/${packId}/README.md`,
  `# ${topicTitle} (\`${packId}\`)

Scaffolded by \`npm run topic:new\`. Next steps:

1. Fill \`packages/content/packs/${packId}/pack.json\` (see checklist.md).
2. Add Tiled maps: \`src/tiled/${packId}-hub.tmx\` and \`${packId}-boss.tmx\` (base64 layers).
3. Expand \`server.ts\` events to match \`manifest.json\` (ambient NPCs, more lessons).
4. Register the module in \`src/server.ts\` and \`src/config/config.client.ts\`.
5. Export pack JSON from \`packages/content/index.ts\` and add to \`PACK_RAW\` in
   \`src/modules/codequest-core/pack.ts\`.
6. Set active pack: \`CODEQUEST_PACK=${packId}\` (or switch default when ready).
7. Run \`npm run harness:check -- ${packId}\`.
`
)

for (const f of files) {
  fs.mkdirSync(path.dirname(f.full), { recursive: true })
  fs.writeFileSync(f.full, f.contents, 'utf8')
  console.log(`created ${f.rel}`)
}

console.log(`
Scaffold ready for ${packId}.

Remember:
  - Register provide${toPascal(packId)}() in src/server.ts + config.client.ts
  - Author TMX maps (base64) named in pack.maps[].tiledId
  - Fill every pack.json slot; skeleton is incomplete by design
  - npm run harness:check -- ${packId}
`)

function toPascal(id) {
  return id
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')
}
