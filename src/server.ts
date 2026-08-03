import {
  createServer,
  provideServerModules,
  provideSaveStorage,
} from "@rpgjs/server";
import { provideTiledMap } from "@rpgjs/tiledmap/server";
import { provideCodequestCore } from "./modules/codequest-core";
import { provideCodequestWorld } from "./modules/codequest-world";
import { provideGoBasics } from "./modules/go-basics";
import { provideAgenticVsGenai } from "./modules/agentic-vs-genai";
import { getPack, getActivePackId } from "./modules/codequest-core/pack";
import { CodequestSaveStorageStrategy } from "./modules/codequest-core/save";

// Validate the content pack at boot: a pack with missing template
// slots must fail loudly, never load silently.
getPack();

export default createServer({
  providers: [
    provideCodequestCore(),
    provideCodequestWorld(),
    provideGoBasics(),
    provideAgenticVsGenai(),
    provideSaveStorage(
      new CodequestSaveStorageStrategy({
        key: `codequest-save-${getActivePackId()}`,
      })
    ),
    provideServerModules([]),
    provideTiledMap(),
  ],
});
