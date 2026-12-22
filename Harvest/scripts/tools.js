// Vein Miner and Tree Capitator (Harvest 1.8.0).
//   Vein Miner: sneak while mining an ore with a pickaxe that can harvest it, and the connected ores of the same kind
//     (deepslate and stone variants count as one kind) break too, up to VEIN_MAX. Silk Touch, Fortune and Unbreaking
//     work, every extra block costs durability, and the extra blocks get 2x drops and AutoSmelt like a normal break.
//   Tree Capitator: chopping a log with an axe fells the logs of the same kind connected to it at or above it, up to
//     TREE_MAX. Only natural trees: at least one leaf block the world grew (not placed by a player) must touch the logs,
//     so log builds are safe. Sneak to chop one log only. Every extra log costs durability.
//     With tree_replant on, a sapling of the same kind (a fungus for Nether stems) is planted where each felled log
//     at the chopped height stood, if the ground under it can grow one; a 2x2 trunk gets four. The sapling is free.
// Both have a server switch (/zc:harvest) and a per-player toggle (/zc:vm, /zc:tc; on by default).
// In creative the extra blocks are removed without drops or wear.
import {
  world, system, GameMode, ItemComponentTypes, ItemStack, CommandPermissionLevel, CustomCommandStatus, CustomCommandParamType,
} from "@minecraft/server";
import { on } from "./features.js";
import { queueLeafCheck } from "./farming.js";
import { tagged } from "./style.js";
import { withAllowed } from "./claims.js";

const VEIN_MAX = 64;   // extra ore blocks per break
const TREE_MAX = 192;  // extra logs per break
const TREE_RADIUS = 8; // logs further than this (horizontally) from the chopped log are left alone

// main.js listens here and gives the extra ore blocks 2x drops and AutoSmelt (same format as the hammer script event)
const extraHandlers = [];
export function onExtraBlocks(fn) { extraHandlers.push(fn); }

// ---- per-player toggles
const PREFS = {
  vm: { key: "hv:vein_miner", name: "Vein Miner", sw: "vein_miner" },
  tc: { key: "hv:tree_capitator", name: "Tree Capitator", sw: "tree_capitator" },
};
const prefOn = (player, k) => { try { return player.getDynamicProperty(PREFS[k].key) !== false; } catch { return true; } };

// ---- what a pickaxe can harvest (a pickaxe too weak for an ore gets no vein)
const PICK_TIER = {
  "minecraft:wooden_pickaxe": 0, "minecraft:golden_pickaxe": 0, "minecraft:stone_pickaxe": 1, "minecraft:copper_pickaxe": 1,
  "minecraft:iron_pickaxe": 2, "minecraft:diamond_pickaxe": 3, "minecraft:netherite_pickaxe": 3,
};
const ORE_TIER = {
  coal_ore: 0, quartz_ore: 0, nether_gold_ore: 0,
  copper_ore: 1, iron_ore: 1, lapis_ore: 1,
  gold_ore: 2, redstone_ore: 2, diamond_ore: 2, emerald_ore: 2,
  ancient_debris: 3,
};
// deepslate_iron_ore -> iron_ore, lit_deepslate_redstone_ore -> redstone_ore
function oreKind(id) {
  if (typeof id !== "string" || !id.startsWith("minecraft:")) return undefined;
  const base = id.slice(10).replace(/^lit_/, "").replace(/^deepslate_/, "");
  return ORE_TIER[base] !== undefined ? base : undefined;
}

// ---- trees
const isLog = (id) => typeof id === "string" && id.startsWith("minecraft:") && !id.startsWith("minecraft:stripped_")
  && id !== "minecraft:mushroom_stem" && (id.endsWith("_log") || id.endsWith("_stem"));
const NETHER_CROWN = new Set(["minecraft:nether_wart_block", "minecraft:warped_wart_block", "minecraft:shroomlight"]);
// leaves the world grew (placed leaves have persistent_bit set), or the crown of a huge Nether fungus
function naturalLeaves(block) {
  const id = block.typeId;
  if (NETHER_CROWN.has(id)) return true;
  if (!id.endsWith("_leaves") && !id.endsWith("_leaves_flowered")) return false;
  try { return block.permutation.getState("persistent_bit") === false; } catch { return false; }
}

const N26 = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) N26.push([x, y, z]);
const lkey = (l) => `${l.x},${l.y},${l.z}`;

// Connected blocks (26 neighbours) from start (already broken, so not included), nearest first.
// match(block) says if a block belongs; allow(loc) limits the search; seen(block) is told about every block read.
function collect(dim, start, max, match, allow, seen) {
  const out = [], visited = new Set([lkey(start)]), queue = [start];
  for (let i = 0; i < queue.length && out.length < max; i++) {
    const c = queue[i];
    for (const [dx, dy, dz] of N26) {
      const l = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      const k = lkey(l);
      if (visited.has(k) || !allow(l)) continue;
      visited.add(k);
      let b;
      try { b = dim.getBlock(l); } catch { continue; }
      if (!b) continue;
      if (seen) seen(b);
      if (!match(b)) continue;
      out.push(b);
      queue.push(l);
      if (out.length >= max) break;
    }
  }
  return out;
}

function isCreative(p) { try { return p.getGameMode() === GameMode.Creative; } catch { return false; } }

// one point of wear (Unbreaking can skip it); breaks the tool at 0 and returns undefined
function wear(player, item) {
  const durability = item.getComponent(ItemComponentTypes.Durability);
  if (!durability) return item;
  const unbreaking = item.getComponent(ItemComponentTypes.Enchantable)?.getEnchantment("unbreaking");
  if (unbreaking && Math.random() > 1 / (unbreaking.level + 1)) return item;
  const eq = player.getComponent("minecraft:equippable");
  if (durability.damage + 1 >= durability.maxDurability) {
    eq?.setEquipment("Mainhand", undefined);
    try { player.playSound("random.break"); } catch { }
    return undefined;
  }
  durability.damage += 1;
  eq?.setEquipment("Mainhand", item);
  return item;
}

function fortuneDrops(level) {
  const multiplier = (1 / (level + 2)) + ((level + 1) / 2);
  return Math.floor(Math.random() * (multiplier - 1) + 1);
}

// the tool in the main hand now, if it is still the one that broke the block
function heldTool(player, before) {
  try {
    const item = player.getComponent("minecraft:equippable")?.getEquipment("Mainhand");
    return item && item.typeId === before.typeId ? item : undefined;
  } catch { return undefined; }
}

function veinMine(player, dim, loc, brokenId, tool) {
  const kind = oreKind(brokenId);
  const tier = PICK_TIER[tool.typeId];
  if (!kind || tier === undefined || tier < ORE_TIER[kind]) return;
  const found = collect(dim, loc, VEIN_MAX, (b) => oreKind(b.typeId) === kind,
    (l) => Math.abs(l.x - loc.x) <= 8 && Math.abs(l.y - loc.y) <= 8 && Math.abs(l.z - loc.z) <= 8);
  if (!found.length) return;
  // ore inside a claim the player cannot break in stays
  withAllowed(player, dim, found, (blocks) => mineBlocks(player, dim, loc, kind, tool, blocks));
}

function mineBlocks(player, dim, loc, kind, tool, blocks) {
  if (!blocks.length) return;
  if (isCreative(player)) { for (const b of blocks) { try { b.setType("minecraft:air"); } catch { } } return; }
  let item = heldTool(player, tool);
  if (!item) return; // the pickaxe broke on the first block
  const ench = item.getComponent(ItemComponentTypes.Enchantable);
  const silk = ench?.getEnchantment("silk_touch"), fortune = ench?.getEnchantment("fortune");
  // item entities already lying around, so 2x drops does not double them
  let reach = 0;
  for (const b of blocks) reach = Math.max(reach, Math.hypot(b.location.x - loc.x, b.location.y - loc.y, b.location.z - loc.z));
  let before = [];
  try { before = dim.getEntities({ type: "minecraft:item", location: { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 }, maxDistance: reach + 6 }).map((e) => e.id); } catch { }
  const broken = [];
  for (const b of blocks) {
    if (!item) break; // the pickaxe broke
    try {
      const id = b.typeId;
      if (oreKind(id) !== kind) continue;
      const { x, y, z } = b.location;
      // glowing redstone ore gives the normal ore block
      const silkStack = !silk ? undefined : id.includes(":lit_") ? new ItemStack(id.replace(":lit_", ":"), 1) : b.getItemStack(1);
      const center = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
      // items that already lie in this spot are not this ore's drop: never copied or removed
      const old = new Set(dim.getEntitiesAtBlockLocation(center).map((e) => e.id));
      dim.runCommand(`fill ${x} ${y} ${z} ${x} ${y} ${z} air destroy`);
      broken.push({ x, y, z, id });
      const fresh = dim.getEntitiesAtBlockLocation(center).filter((e) => !old.has(e.id));
      if (silkStack) {
        for (const e of fresh) if (e.typeId === "minecraft:item" || e.typeId === "minecraft:xp_orb") e.remove();
        dim.spawnItem(silkStack, center);
      } else if (fortune && kind !== "ancient_debris") {
        for (const e of fresh) {
          if (e.typeId !== "minecraft:item") continue;
          const st = e.getComponent("minecraft:item")?.itemStack;
          for (let n = fortuneDrops(fortune.level); st && n > 0; n--) dim.spawnItem(st, center);
        }
      }
      item = wear(player, item);
    } catch { }
  }
  if (!broken.length) return;
  const m = { p: player.id, d: dim.id, silk: !!silk, blocks: broken, before };
  for (const fn of extraHandlers) { try { fn(m); } catch { } }
}

// ---- replanting after Tree Capitator
const SAPLING = {
  oak_log: "oak_sapling", spruce_log: "spruce_sapling", birch_log: "birch_sapling", jungle_log: "jungle_sapling",
  acacia_log: "acacia_sapling", dark_oak_log: "dark_oak_sapling", cherry_log: "cherry_sapling", pale_oak_log: "pale_oak_sapling",
  mangrove_log: "mangrove_propagule", crimson_stem: "crimson_fungus", warped_stem: "warped_fungus",
};
const SOIL = new Set(["minecraft:grass_block", "minecraft:dirt", "minecraft:coarse_dirt", "minecraft:podzol", "minecraft:rooted_dirt",
  "minecraft:moss_block", "minecraft:mud", "minecraft:muddy_mangrove_roots", "minecraft:mycelium", "minecraft:dirt_with_roots"]);
const FUNGUS_SOIL = { crimson_fungus: "minecraft:crimson_nylium", warped_fungus: "minecraft:warped_nylium" };
function replant(dim, spots, logId) {
  const sap = SAPLING[logId.replace("minecraft:", "")];
  if (!sap) return;
  system.runTimeout(() => {
    for (const l of spots) {
      try {
        const b = dim.getBlock(l), below = dim.getBlock({ x: l.x, y: l.y - 1, z: l.z });
        if (!b?.isAir || !below) continue;
        const ok = FUNGUS_SOIL[sap] ? below.typeId === FUNGUS_SOIL[sap] : SOIL.has(below.typeId);
        if (ok) b.setType(`minecraft:${sap}`);
      } catch { }
    }
  }, 2);
}

function fellTree(player, dim, loc, brokenId, tool) {
  let natural = false;
  const logs = collect(dim, loc, TREE_MAX, (b) => b.typeId === brokenId,
    (l) => l.y >= loc.y && Math.abs(l.x - loc.x) <= TREE_RADIUS && Math.abs(l.z - loc.z) <= TREE_RADIUS,
    (b) => { if (!natural && naturalLeaves(b)) natural = true; });
  if (!logs.length || !natural) return;
  // logs inside a claim the player cannot break in stay
  withAllowed(player, dim, logs, (allowed) => fellLogs(player, dim, loc, brokenId, tool, allowed));
}

function fellLogs(player, dim, loc, brokenId, tool, logs) {
  // the chopped log and the felled logs beside it at the same height (a 2x2 trunk) get a sapling
  const stump = on("tree_replant") ? [{ ...loc }, ...logs.filter((b) => b.location.y === loc.y).map((b) => ({ ...b.location }))] : [];
  if (isCreative(player)) { for (const b of logs) { try { b.setType("minecraft:air"); } catch { } } if (stump.length) replant(dim, stump, brokenId); return; }
  let item = heldTool(player, tool);
  for (const b of logs) {
    if (!item) break; // the axe broke
    try {
      if (b.typeId !== brokenId) continue;
      const { x, y, z } = b.location;
      dim.runCommand(`fill ${x} ${y} ${z} ${x} ${y} ${z} air destroy`);
      queueLeafCheck(dim, b.location);
      item = wear(player, item);
    } catch { }
  }
  if (stump.length) replant(dim, stump, brokenId);
}

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  try {
    const player = ev.player, tool = ev.itemStackBeforeBreak;
    if (!player || !tool) return;
    const id = ev.brokenBlockPermutation.type.id;
    const dim = ev.block.dimension, loc = ev.block.location;
    if (player.isSneaking) {
      if (oreKind(id) && on("vein_miner") && prefOn(player, "vm")) veinMine(player, dim, loc, id, tool);
    } else if (isLog(id) && tool.typeId.endsWith("_axe") && on("tree_capitator") && prefOn(player, "tc")) {
      fellTree(player, dim, loc, id, tool);
    }
  } catch { }
});

// ---- /zc:vm and /zc:tc: each player's own toggle
system.beforeEvents.startup.subscribe((init) => {
  for (const [cmd, pref] of Object.entries(PREFS)) {
    init.customCommandRegistry.registerCommand({
      name: `zc:${cmd}`,
      description: `${pref.name}: toggle on/off (or on, off, status)`,
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
      optionalParameters: [{ name: "state", type: CustomCommandParamType.String }],
    }, (origin, arg) => {
      if (!on(pref.sw)) return { status: CustomCommandStatus.Failure, message: `${pref.name} is turned off by staff.` };
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") return { status: CustomCommandStatus.Failure, message: "Players only." };
      const a = String(arg ?? "").toLowerCase();
      let state = prefOn(player, cmd);
      if (a === "on") state = true;
      else if (a === "off") state = false;
      else if (a === "") state = !state;
      else if (a !== "status") return { status: CustomCommandStatus.Failure, message: `Use /zc:${cmd}, /zc:${cmd} on, /zc:${cmd} off or /zc:${cmd} status.` };
      system.run(() => {
        try {
          if (a !== "status") player.setDynamicProperty(pref.key, state ? undefined : false);
          player.sendMessage(tagged(`${pref.name} is §p${state ? "on" : "off"}§f.`));
        } catch { }
      });
      return { status: CustomCommandStatus.Success };
    });
  }
});
