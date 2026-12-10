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
import { provideJpSakuraVillage } from "./modules/jp-sakura-village";
import {
  getAnyPack,
  getActivePackId,
  getSaveStorageKey,
} from "./modules/codequest-core/pack";
import { CodequestSaveStorageStrategy } from "./modules/codequest-core/save";

// Validate the active content pack at boot: fail loudly, never load silently.
getAnyPack();

export default createServer({
  providers: [
    provideCodequestCore(),
    provideCodequestWorld(),
    provideGoBasics(),
    provideAgenticVsGenai(),
    provideJpSakuraVillage(),
    provideSaveStorage(
      new CodequestSaveStorageStrategy({
        key: getSaveStorageKey(getActivePackId()),
      })
    ),
    provideServerModules([]),
    provideTiledMap(),
  ],
});
