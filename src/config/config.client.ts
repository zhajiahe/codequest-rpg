import { provideClientGlobalConfig, provideClientModules, Presets } from "@rpgjs/client";
import { provideVueGui, vueGui } from "@rpgjs/vue";
import { provideTiledMap } from "@rpgjs/tiledmap/client";
import { provideCodequestCore } from "../modules/codequest-core";
import { provideCodequestWorld } from "../modules/codequest-world";
import { provideGoBasics } from "../modules/go-basics";
import { provideAgenticVsGenai } from "../modules/agentic-vs-genai";
import { provideJpSakuraVillage } from "../modules/jp-sakura-village";
import PlacementQuiz from "../gui/PlacementQuiz.vue";
import PuzzlePanel from "../gui/PuzzlePanel.vue";
import BossBattle from "../gui/BossBattle.vue";
import TopicComplete from "../gui/TopicComplete.vue";
import HudOverlay from "../gui/HudOverlay.vue";
import CaveArrival from "../gui/CaveArrival.vue";
import WeatherOverlay from "../gui/WeatherOverlay.vue";
import TitleScreen from "../gui/TitleScreen.vue";
import QuestInteractionPanel from "../gui/QuestInteractionPanel.vue";

export default {
  providers: [
    provideTiledMap({
      basePath: "map",
    }),
    // Action defaults to Space; Enter is also bound so PlacementQuiz copy stays accurate.
    provideClientGlobalConfig({
      keyboardControls: {
        action: ["space", "enter"],
      },
    }),
    provideCodequestCore(),
    provideCodequestWorld(),
    provideGoBasics(),
    provideAgenticVsGenai(),
    provideJpSakuraVillage(),
    provideVueGui({
      selector: "#vue-gui-overlay",
      createIfNotFound: true,
    }),
    provideClientModules([
      {
        spritesheets: [
          {
            id: "hero",
            image: "spritesheets/hero.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "female",
            image: "spritesheets/female.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          // Village fauna (LPC → RM 3×4 sheets; see docs/assets-licenses.md)
          {
            id: "animal-chicken",
            image: "spritesheets/animal-chicken.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "animal-cow",
            image: "spritesheets/animal-cow.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "animal-pig",
            image: "spritesheets/animal-pig.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "animal-sheep",
            image: "spritesheets/animal-sheep.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "animal-dog",
            image: "spritesheets/animal-dog.png",
            ...Presets.RMSpritesheet(3, 4),
          },
          {
            id: "animal-cat",
            image: "spritesheets/animal-cat.png",
            ...Presets.RMSpritesheet(3, 4),
          },
        ],
        gui: [
          vueGui({ id: "cq-title", component: TitleScreen }),
          vueGui({ id: "cq-hud", component: HudOverlay }),
          vueGui({ id: "cq-weather", component: WeatherOverlay }),
          vueGui({ id: "cq-placement", component: PlacementQuiz }),
          vueGui({ id: "cq-puzzle", component: PuzzlePanel }),
          vueGui({ id: "cq-boss", component: BossBattle }),
          vueGui({ id: "cq-complete", component: TopicComplete }),
          vueGui({ id: "cq-cave-arrival", component: CaveArrival }),
          vueGui({ id: "cq-quest-scene", component: QuestInteractionPanel }),
        ],
      },
    ]),
  ],
};
