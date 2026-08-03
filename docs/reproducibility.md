# Determinism and reproducibility policy

CodeQuest's promise: **the same inputs always produce the same game.**

## Where determinism is enforced

1. **No RNG anywhere in gameplay.** No `Math.random()` in modules or packs.
   Search the repo before merging: `rg "Math.random" src packages` must
   return nothing.
2. **Placement is a pure function.** `scorePlacement(pack, answers)` maps the
   answer set to a correct-count and a tier via fixed rubric thresholds.
   Same answers ⇒ same tier, every run.
3. **Tiers select, never generate.** `difficultyTiers` maps a tier to
   *pre-authored* puzzle ids and a boss id. Content is written by humans at
   authoring time, chosen (not created) at runtime.
4. **Battle math is fixed subtraction.** Each boss move has constant damage
   values. The same move sequence always produces the same HP trace and the
   same outcome.
5. **Progression is flag-based.** Story gates read player variables
   (declared in the pack's `variables[]`). No time-based or order-random
   unlocks.
6. **Validation at boot.** `validateContentPack()` (Zod) rejects any pack
   with missing slots or dangling ids before the game starts.

## Save/checkpoint model

- Storage: `LocalStorageSaveStorageStrategy` under the `codequest-save` key,
  slot 0 as the checkpoint slot.
- Checkpoints happen after: placement submit, each solved puzzle, boss win.
- On boot the server attempts `player.load(0)`; if it restores a profile
  with a difficulty tier, the run resumes (position, flags, tier). Otherwise
  the placement quiz opens.

## What is allowed to vary

- The player's path through the hub and shared overworld routes (movement is free).
- Authored **weather** differs by map (`clear|wind|rain|snow|fog`) but is fixed per map — never rolled.
- The order of *retries* on failed puzzles/bosses.
- Nothing else: dialogue, puzzles, boss scripts, and unlock structure are
  identical run to run for a given (pack version, tier).
