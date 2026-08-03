/**
 * topic:from-source — authoring-time pipeline: URL or prompt → validated pack + world bind.
 *
 * Playtime stays deterministic. LLM is NOT called here; ingest is heuristic /
 * template-based so CI and offline authoring remain reproducible. Agents may
 * refine pack.json afterward, then re-run harness:check.
 *
 * Usage:
 *   npm run topic:from-source -- --url https://...
 *   npm run topic:from-source -- --prompt "Teach SQL joins"
 *   npm run topic:from-source -- --url ... --id my-pack --settlement prompt-plaza
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

function arg(name, fallback = undefined) {
  const i = process.argv.indexOf(name)
  if (i === -1) return fallback
  return process.argv[i + 1] ?? fallback
}

function hasFlag(name) {
  return process.argv.includes(name)
}

function kebab(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
}

const url = arg('--url')
const prompt = arg('--prompt')
const forceId = arg('--id')
const settlement = arg('--settlement', 'prompt-plaza')
const dryRun = hasFlag('--dry-run')

if (!url && !prompt) {
  console.error(`Usage:
  npm run topic:from-source -- --url <article-url> [--id pack-id] [--settlement id]
  npm run topic:from-source -- --prompt "Teach X" [--id pack-id]
`)
  process.exit(1)
}

async function fetchText(u) {
  const res = await fetch(u, {
    headers: { 'user-agent': 'CodeQuest-topic-from-source/1.0' },
  })
  if (!res.ok) throw new Error(`fetch ${u} → ${res.status}`)
  const html = await res.text()
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12000)
}

function detectTheme(text) {
  const t = text.toLowerCase()
  if (t.includes('agentic') || t.includes('generative ai') || t.includes('genai')) {
    return 'agentic-vs-genai'
  }
  if (t.includes('golang') || t.includes(' go ') || t.includes('gopher')) {
    return 'go-basics'
  }
  return 'generic'
}

function goalsFromText(text, theme) {
  if (theme === 'agentic-vs-genai') {
    return [
      'Define generative AI vs agentic AI',
      'Describe how agentic systems plan and use tools',
      'Compare workflows and when to use each',
      'Spot risks: hallucination vs runaway autonomy',
    ]
  }
  if (theme === 'go-basics') {
    return [
      'Declare and use variables with Go types',
      'Write control flow with for, if and switch',
      'Define functions with multiple return values',
      'Use structs and idiomatic error handling',
    ]
  }
  const words = text
    .split(/[.!?]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 160)
    .slice(0, 4)
  while (words.length < 3) words.push(`Learn a core concept of the topic (${words.length + 1})`)
  return words.slice(0, 4)
}

function buildPack({ id, topic, goals, theme, settlementId }) {
  const districtId = `district-${id}`
  const bossId = `boss-${kebab(topic)}-medium`
  const nodes = goals.slice(0, 4).map((g, i) => {
    const nid = `node-${i + 1}`
    const flag = `cq_node_${i + 1}_done`
    return {
      id: nid,
      order: i,
      title: g.slice(0, 48),
      prerequisites: i === 0 ? [] : [`cq_node_${i}_done`],
      dialogue: [
        `Welcome. Today we study: ${g}`,
        'Answer carefully — your difficulty tier picks the puzzle.',
      ],
      puzzleIdByTier: {
        easy: `pz-${i + 1}-easy`,
        medium: `pz-${i + 1}-medium`,
        hard: `pz-${i + 1}-hard`,
      },
      unlocks: [flag],
      npcEventId: `npc-${nid}`,
    }
  })

  const puzzles = []
  for (let i = 0; i < nodes.length; i++) {
    for (const tier of ['easy', 'medium', 'hard']) {
      puzzles.push({
        id: `pz-${i + 1}-${tier}`,
        type: 'choose-correct',
        prompt: `[${tier}] ${goals[i]} — which statement is true?`,
        choices: [
          { id: 'a', text: 'The accurate definition from the lesson' },
          { id: 'b', text: 'A common misconception' },
          { id: 'c', text: 'An unrelated claim' },
        ],
        correctId: 'a',
        hint: tier === 'hard' ? undefined : 'Re-read the mentor dialogue.',
        explanation: `Correct: this matches the learning goal — ${goals[i]}`,
      })
    }
  }

  const hubTiled =
    settlementId === 'gopher-hamlet'
      ? 'gopher-village'
      : settlementId === 'prompt-plaza'
        ? 'agentic-hub'
        : 'gopher-village'
  const bossTiled =
    settlementId === 'gopher-hamlet'
      ? 'nil-cave'
      : settlementId === 'prompt-plaza'
        ? 'agentic-boss'
        : 'nil-cave'

  return {
    id,
    topic,
    version: '1.0.0',
    learningGoals: goals.slice(0, 4),
    targetAudience: 'Learners exploring this topic via CodeQuest',
    placementQuestions: [1, 2, 3, 4, 5].map((n) => ({
      id: `pq-${n}`,
      prompt: `Placement ${n}: which best matches goal "${goals[(n - 1) % goals.length].slice(0, 40)}"?`,
      choices: [
        { id: 'a', text: 'Accurate answer', correct: n % 2 === 1 },
        { id: 'b', text: 'Plausible distractor', correct: n % 2 === 0 },
        { id: 'c', text: 'Wrong answer', correct: false },
      ],
    })),
    placementRubric: { easyMaxCorrect: 1, mediumMaxCorrect: 3 },
    difficultyTiers: {
      easy: {
        hintsEnabled: true,
        puzzleIds: nodes.map((_, i) => `pz-${i + 1}-easy`),
        bossId: `${bossId.replace('-medium', '')}-easy`,
      },
      medium: {
        hintsEnabled: true,
        puzzleIds: nodes.map((_, i) => `pz-${i + 1}-medium`),
        bossId,
      },
      hard: {
        hintsEnabled: false,
        puzzleIds: nodes.map((_, i) => `pz-${i + 1}-hard`),
        bossId: `${bossId.replace('-medium', '')}-hard`,
      },
    },
    storyNodes: nodes,
    puzzles,
    bosses: ['easy', 'medium', 'hard'].map((tier) => ({
      id: `boss-${kebab(topic)}-${tier}`,
      persona: `Misconception boss for ${topic}`,
      intro: [`A flaw in understanding ${topic} appears!`, 'Choose sound reasoning moves.'],
      maxHp: tier === 'easy' ? 50 : tier === 'medium' ? 80 : 100,
      playerHp: tier === 'easy' ? 60 : tier === 'medium' ? 40 : 30,
      moves: [
        {
          id: 'check-sources',
          label: 'Verify against the lesson',
          description: 'Ground the answer in the learning goals.',
          damageToBoss: 30,
          damageToPlayer: 0,
          isCorrect: true,
        },
        {
          id: 'guess',
          label: 'Guess wildly',
          description: 'Skip reasoning.',
          damageToBoss: 0,
          damageToPlayer: 15,
          isCorrect: false,
        },
        {
          id: 'restate',
          label: 'Restate the definition',
          description: 'Clear conceptual framing.',
          damageToBoss: 20,
          damageToPlayer: 0,
          isCorrect: true,
        },
        {
          id: 'ignore',
          label: 'Ignore the bug',
          description: 'Hope it goes away.',
          damageToBoss: 0,
          damageToPlayer: 10,
          isCorrect: false,
        },
      ],
      winText: ['The misconception dissolves!', `${topic} clarity restored.`],
      loseText: ['The bug overwhelms you…', 'Revisit the lessons and try again.'],
      unlocks: ['cq_beat_boss', 'cq_topic_complete'],
    })),
    maps: [
      {
        id: 'hub',
        tiledId: hubTiled,
        role: 'hub',
        spawn: { x: 592, y: 496 },
        widthPx: 1152,
        heightPx: 896,
        weather: settlementId === 'prompt-plaza' ? 'rain' : 'clear',
      },
      {
        id: 'boss',
        tiledId: bossTiled,
        role: 'boss',
        spawn: { x: 576, y: 704 },
        widthPx: 1152,
        heightPx: 1152,
        weather: 'fog',
      },
    ],
    variables: [
      { name: 'cq_difficulty', description: 'Placement tier' },
      { name: 'cq_placement_correct', description: 'Placement score' },
      ...nodes.map((n, i) => ({
        name: `cq_node_${i + 1}_done`,
        description: `Completed ${n.title}`,
      })),
      { name: 'cq_beat_boss', description: 'Defeated the boss' },
      { name: 'cq_topic_complete', description: 'Finished the pack' },
    ],
    mentorNpcId: 'npc-mentor',
    world: {
      homeSettlementId: settlementId,
      districtId,
      bossMapId:
        settlementId === 'gopher-hamlet'
          ? 'gopher-hamlet-boss'
          : settlementId === 'prompt-plaza'
            ? 'prompt-plaza-boss'
            : undefined,
    },
    engineFlags: {
      difficulty: 'cq_difficulty',
      placementCorrect: 'cq_placement_correct',
      topicComplete: 'cq_topic_complete',
      bossBeaten: 'cq_beat_boss',
    },
    player: { name: 'Learner', graphic: 'hero' },
    save: { schemaVersion: 1, legacyMapIds: [] },
    copy: {
      hubName: topic + ' District',
      bossMapName: 'Cave of Errors',
      mentorTitle: 'the Mentor',
      bossName: 'Misconception',
      placementIntro: `Welcome. Learn ${topic}, then face the boss. Move with arrows; talk with Space or Enter.`,
      placementAfter: `Explore the district. Finish every lesson, then enter the cave.`,
      placementObjective: 'Talk to the Mentor (placement quiz)',
      bossObjective: 'Enter the cave and defeat Misconception',
      mentorWelcome: [
        `Welcome! I guide learners through ${topic}.`,
        'First, a short placement quiz so we pick the right difficulty.',
      ],
      mentorComplete: 'You finished the topic. Well done!',
      mentorReadyForBoss: 'All lessons done — the cave awaits.',
      caveArrivalTitle: 'Cave of Errors',
      caveArrivalBody: 'Misconception waits deeper in — or turn back.',
      caveLeaveLabel: 'Leave cave',
      caveStayLabel: 'Search for Misconception',
      caveEnterPrompt: 'Enter cave',
      caveEnterBlocked: 'Finish every lesson before entering the cave.',
      caveEnterConfirm: 'You step into the dark.',
      completeBody: 'Topic complete. Refresh to replay from your save.',
      completeButton: 'Return',
      lessonNeedMentor: 'Talk to the Mentor first.',
      lessonAlreadyDone: 'Already mastered. Onward!',
      lessonLocked: 'Finish earlier lessons first.',
      bossSealedNeedMentor: 'Talk to the Mentor first.',
      bossAlreadyBeaten: 'The cave is quiet now.',
      bossSealedNeedLessons: 'Master every lesson before the boss.',
    },
    _meta: { theme, generatedBy: 'topic:from-source' },
  }
}

function buildManifest(pack) {
  const hub = pack.maps.find((m) => m.role === 'hub')
  const boss = pack.maps.find((m) => m.role === 'boss')
  const events = [
    {
      id: pack.mentorNpcId,
      kind: 'mentor',
      mapTiledId: hub.tiledId,
      x: 544,
      y: 320,
    },
    ...pack.storyNodes.map((n, i) => ({
      id: n.npcEventId,
      kind: 'lesson',
      mapTiledId: hub.tiledId,
      storyNodeId: n.id,
      x: 160 + (i % 2) * 672,
      y: 384 + Math.floor(i / 2) * 320,
    })),
    {
      id: 'npc-cave-entrance',
      kind: 'boss-entrance',
      mapTiledId: hub.tiledId,
      x: 576,
      y: 704,
    },
    {
      id: 'npc-cave-exit',
      kind: 'boss-exit',
      mapTiledId: boss.tiledId,
      x: 576,
      y: 576,
    },
    {
      id: 'npc-boss',
      kind: 'boss-encounter',
      mapTiledId: boss.tiledId,
      x: 704,
      y: 640,
    },
  ]
  return {
    packId: pack.id,
    moduleId: pack.id,
    events,
  }
}

function patchAtlasDistrict(pack) {
  const atlasPath = path.join(root, 'packages', 'world', 'atlas.json')
  const atlas = JSON.parse(fs.readFileSync(atlasPath, 'utf8'))
  const districtId = pack.world.districtId
  const existing = atlas.districts.findIndex((d) => d.id === districtId || d.packId === pack.id)
  const entry = {
    id: districtId,
    packId: pack.id,
    settlementId: pack.world.homeSettlementId,
    label: `${pack.topic} district`,
  }
  if (existing >= 0) atlas.districts[existing] = entry
  else atlas.districts.push(entry)

  const settlement = atlas.settlements.find((s) => s.id === pack.world.homeSettlementId)
  if (settlement && !settlement.districtIds.includes(districtId)) {
    settlement.districtIds.push(districtId)
  }
  fs.writeFileSync(atlasPath, JSON.stringify(atlas, null, 2) + '\n')
  console.log(`Updated atlas district → ${districtId} @ ${pack.world.homeSettlementId}`)
}

const sourceText = url ? await fetchText(url) : String(prompt)
const theme = detectTheme(sourceText + ' ' + (url || ''))
const goals = goalsFromText(sourceText, theme)
const topicTitle =
  theme === 'agentic-vs-genai'
    ? 'Generative AI & Agentic AI'
    : theme === 'go-basics'
      ? 'Golang'
      : (prompt || 'New Topic').slice(0, 48)
const packId =
  forceId ||
  (theme !== 'generic' ? theme : kebab(topicTitle) || `topic-${Date.now().toString(36)}`)

// Known full packs: prefer not to overwrite hand-authored content unless --force
const packDir = path.join(root, 'packages', 'content', 'packs', packId)
const packPath = path.join(packDir, 'pack.json')
if (fs.existsSync(packPath) && !hasFlag('--force')) {
  if (packId === 'agentic-vs-genai' || packId === 'go-basics') {
    console.log(`Pack ${packId} already exists (hand-authored). Binding world + verifying…`)
    const existing = JSON.parse(fs.readFileSync(packPath, 'utf8'))
    if (!existing.world) {
      existing.world = {
        homeSettlementId: settlement,
        districtId: `district-${packId}`,
        bossMapId:
          settlement === 'gopher-hamlet' ? 'gopher-hamlet-boss' : 'prompt-plaza-boss',
      }
      // ensure weather on maps
      for (const m of existing.maps) {
        if (!m.weather) {
          m.weather =
            m.role === 'boss' ? 'fog' : m.tiledId.includes('agentic-hub') ? 'rain' : 'clear'
        }
      }
      fs.writeFileSync(packPath, JSON.stringify(existing, null, 2) + '\n')
    }
    patchAtlasDistrict(existing)
    const check = spawnSync('npx', ['tsx', 'scripts/harness-check.ts', packId], {
      cwd: root,
      stdio: 'inherit',
      shell: true,
    })
    process.exit(check.status ?? 1)
  }
  console.error(`Refusing to overwrite ${packPath} (pass --force)`)
  process.exit(1)
}

const pack = buildPack({
  id: packId,
  topic: topicTitle,
  goals,
  theme,
  settlementId: settlement,
})
delete pack._meta

if (dryRun) {
  console.log(JSON.stringify(pack, null, 2))
  process.exit(0)
}

// Scaffold module if missing
const topicNew = spawnSync('npm', ['run', 'topic:new', '--', packId], {
  cwd: root,
  encoding: 'utf8',
  shell: true,
})
if (topicNew.status !== 0 && !fs.existsSync(path.join(root, 'src', 'modules', packId))) {
  console.warn(topicNew.stderr || topicNew.stdout)
}

fs.mkdirSync(packDir, { recursive: true })
fs.writeFileSync(packPath, JSON.stringify(pack, null, 2) + '\n')
fs.writeFileSync(
  path.join(packDir, 'manifest.json'),
  JSON.stringify(buildManifest(pack), null, 2) + '\n'
)
patchAtlasDistrict(pack)

console.log(`Wrote ${packPath}`)
console.log('Next: register pack in packages/content/index.ts + codequest-core/pack.ts if new.')
console.log('Running harness:check…')
const check = spawnSync('npx', ['tsx', 'scripts/harness-check.ts', packId], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
})
process.exit(check.status ?? 1)
