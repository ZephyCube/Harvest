import { world, system } from "@minecraft/server";
import { defineModules } from "./modules.js";

// The Harvest switches. /zc:harvest opens a menu of categories, then one switch each; /zc:harvest <key> on|off also works
// (/zc:oresmodules, the name from before 1.8.0, still works). Saved in the world property wo:modules.
const SWITCHES = [
  { key: "ores_overworld", category: "More ores", name: "2x ores: Overworld", label: "extra coal, iron, copper, gold, redstone, lapis and diamond veins in chunks near players", defaultOff: true },
  { key: "ores_nether", category: "More ores", name: "2x ores: Nether", label: "extra Nether quartz and Nether gold veins in chunks near players", defaultOff: true },
  { key: "debris_nether", category: "More ores", name: "2x ancient debris: Nether", label: "extra ancient debris (one large and one small vein per chunk, like vanilla)", defaultOff: true },
  { key: "drops_overworld", category: "Double drops", name: "2x ore drops: Overworld", label: "ores broken in the Overworld (and the End) drop twice", defaultOff: true },
  { key: "drops_nether", category: "Double drops", name: "2x ore drops: Nether", label: "ores broken in the Nether drop twice", defaultOff: true },
  { key: "drops_debris", category: "Double drops", name: "2x ore drops: ancient debris", label: "ancient debris drops twice (only debris the world generated: debris a player placed never doubles)", defaultOff: true },
  { key: "autosmelt", category: "Tools", name: "AutoSmelt", label: "smelts ore and sand drops automatically (/zc:as, config item, lore)", defaultOff: true },
  { key: "vein_miner", category: "Tools", name: "Vein Miner", label: "sneak while mining an ore with a pickaxe to mine the whole vein (/zc:vm)", defaultOff: true },
  { key: "tree_capitator", category: "Tools", name: "Tree Capitator", label: "chopping a log of a natural tree with an axe fells the whole tree; sneak to chop one log (/zc:tc)", defaultOff: true },
  { key: "tree_replant", category: "Tools", name: "Tree Capitator replants", label: "after Tree Capitator fells a tree, a sapling (or fungus) of the same kind is planted on the stump; 2x2 trees get four", defaultOff: true },
  { key: "leaf_decay", category: "Farming", name: "Fast leaf decay", label: "after a log is broken, the natural leaves no log holds any more fall within about two seconds", defaultOff: true },
  { key: "replant", category: "Farming", name: "Auto-replant", label: "breaking a fully grown crop plants it again with a seed from the drops; sneak to break it without replanting", defaultOff: true },
];

// One-time move from the 1.5.0-1.7.0 settings: the "veins" and "double_drops" switches plus the dimension switches
// in wo:dims become the switches above, with the same effect as before. Runs before modules.js reads wo:modules.
system.run(() => {
  try {
    const rawDims = world.getDynamicProperty("wo:dims");
    let mods = [];
    try { const s = world.getDynamicProperty("wo:modules"); if (typeof s === "string") mods = JSON.parse(s); } catch { }
    if (typeof rawDims !== "string" && !mods.includes("veins") && !mods.includes("double_drops")) return;
    const d = { veinsOverworld: true, veinsNether: false, debrisNether: false, dropsOverworld: true, dropsNether: true };
    try { const o = JSON.parse(rawDims ?? "{}"); for (const k of Object.keys(d)) if (typeof o[k] === "boolean") d[k] = o[k]; } catch { }
    const veins = !mods.includes("veins"), drops = !mods.includes("double_drops");
    const state = {
      ores_overworld: veins && d.veinsOverworld, ores_nether: veins && d.veinsNether, debris_nether: veins && d.debrisNether,
      drops_overworld: drops && d.dropsOverworld, drops_nether: drops && d.dropsNether, drops_debris: drops, autosmelt: !mods.includes("autosmelt"),
    };
    // modules.js format: keys that are off (default-on switches), "+key" for default-off switches that are on
    // switches added later (vein_miner, tree_capitator) keep their default
    const out = SWITCHES.flatMap((s) => { const v = state[s.key] ?? !s.defaultOff; return s.defaultOff ? (v ? ["+" + s.key] : []) : (v ? [] : [s.key]); });
    world.setDynamicProperty("wo:modules", JSON.stringify(out));
    world.setDynamicProperty("wo:dims", undefined);
  } catch { }
});

export const on = defineModules("wo", "zc:harvest", "Harvest", SWITCHES, [], ["zc:oresmodules"]);

// true when the feature ("veins", "debris" or "drops") is on in that dimension
export function appliesIn(feature, dimId) {
  const nether = dimId === "minecraft:nether";
  if (feature === "debris") return nether && on("debris_nether");
  if (feature === "veins") return nether ? on("ores_nether") : dimId === "minecraft:overworld" && on("ores_overworld");
  return nether ? on("drops_nether") : on("drops_overworld");
}
