# Authoring pipeline (prompt / URL → game)

CodeQuest creates games at **authoring time**, never at playtime.

See `npm run topic:from-source` and `packages/world/atlas.json`.

## Commands

```bash
npm run topic:from-source -- --url https://www.ibm.com/think/topics/agentic-ai-vs-generative-ai
npm run topic:from-source -- --prompt "Teach SQL joins for beginners" --id sql-joins --settlement prompt-plaza
npm run topic:from-source -- --prompt "Rust ownership" --dry-run
```

Existing packs (`go-basics`, `agentic-vs-genai`) are not overwritten unless `--force`.

## Rules

- AI fills pack slots at authoring time only.
- Playtime: no LLM, no pedagogy RNG, weather is authored per map.
- `harness:check` must pass before shipping.
- Topics bind as districts on the shared knowledge world atlas.

See also rpg-template.md and reproducibility.md.
