// Auto-replant and fast leaf decay (Harvest 1.10.0).
//   Auto-replant (switch "replant"): breaking a fully grown crop (wheat, carrots, potatoes, beetroot, Nether wart, cocoa)
//     plants it again. The seed comes from the drops (or, if none dropped, from the player's inventory); with no seed
//     anywhere the spot stays empty. Sneak to break a crop without replanting. Not in creative. Only blocks a player
//     really broke count, so claims and safezones that cancel the break also stop the replant.
//   Fast leaf decay (switch "leaf_decay"): after a player breaks a log (by hand, or a whole tree with Tree Capitator),
//     the natural leaves that no log holds any more (more than 6 leaves away from a log, like vanilla) fall within about
//     two seconds instead of slowly over minutes. They drop saplings, sticks and apples as usual. Leaves a player placed
//     never decay.
import { world, system, GameMode } from "@minecraft/server";
import { on } from "./features.js";

// ---------------------------------------------------------------- auto-replant
// crop block -> growth state, its fully grown value, the seed item
const CROPS = {
  "minecraft:wheat": { state: "growth", max: 7, seed: "minecraft:wheat_seeds" },
  "minecraft:carrots": { state: "growth", max: 7, seed: "minecraft:carrot" },
  "minecraft:potatoes": { state: "growth", max: 7, seed: "minecraft:potato" },
  "minecraft:beetroot": { state: "growth", max: 7, seed: "minecraft:beetroot_seeds" },
  "minecraft:nether_wart": { state: "age", max: 3, seed: "minecraft:nether_wart" },
  "minecraft:cocoa": { state: "age", max: 2, seed: "minecraft:cocoa_beans" },
};

function isCreative(p) { try { return p.getGameMode() === GameMode.Creative; } catch { return false; } }

// takes one seed from the item entities that just dropped at the block
function seedFromDrops(dim, loc, seed) {
  let ents = [];
  try { ents = dim.getEntities({ type: "minecraft:item", location: { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 }, maxDistance: 1.5 }); } catch { }
  for (const e of ents) {
    try {
      const comp = e.getComponent("minecraft:item");
      const st = comp?.itemStack;
      if (!st || st.typeId !== seed) continue;
      if (st.amount <= 1) { e.remove(); return true; }
      const rest = st.clone();
      rest.amount = st.amount - 1;
      const at = e.location;
      e.remove();
      dim.spawnItem(rest, at);
      return true;
    } catch { }
  }
  return false;
}
// takes one seed from the player's inventory
function seedFromInventory(player, seed) {
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
      const st = inv.getItem(i);
      if (!st || st.typeId !== seed) continue;
      if (st.amount <= 1) inv.setItem(i, undefined);
      else { st.amount -= 1; inv.setItem(i, st); }
      return true;
    }
  } catch { }
  return false;
}

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  try {
    const perm = ev.brokenBlockPermutation, crop = CROPS[perm.type.id];
    if (!crop || !on("replant")) return;
    const player = ev.player;
    if (!player || player.isSneaking || isCreative(player)) return;
    let grown;
    try { grown = perm.getState(crop.state) >= crop.max; } catch { return; }
    if (!grown) return;
    const dim = ev.block.dimension, loc = { ...ev.block.location };
    // a tick later the drops are on the ground
    system.runTimeout(() => {
      try {
        const b = dim.getBlock(loc);
        if (!b || !b.isAir) return; // something else is there now
        if (!seedFromDrops(dim, loc, crop.seed) && !(player.isValid && seedFromInventory(player, crop.seed))) return;
        b.setPermutation(perm.withState(crop.state, 0));
      } catch { }
    }, 1);
  } catch { }
});

// ---------------------------------------------------------------- fast leaf decay
const LEAF_RANGE = 6;       // leaves more than this many steps (through leaves) from a log decay, like vanilla
const REACH = 6;           // only leaves within this many blocks (sideways) of a broken log fall; the rest decay the vanilla way
const SEARCH = REACH + LEAF_RANGE; // leaves are followed this far, so every path to a log that counts is seen
const MAX_LEAVES = 4000;    // per check, so a forest of joined crowns cannot stall the server
const PER_TICK = 12;        // leaves removed per tick

const isLeaves = (id) => typeof id === "string" && (id.endsWith("_leaves") || id.endsWith("_leaves_flowered"));
// anything that holds leaves up: logs, wood, stems, hyphae, stripped or not
const isTrunk = (id) => typeof id === "string" && /(_log|_wood|_stem|_hyphae)$/.test(id) && id !== "minecraft:mushroom_stem";
const F6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const key = (x, y, z) => `${x},${y},${z}`;

// broken logs waiting for a check, per dimension
const queued = new Map(); // dimId -> Map("x,y,z" -> {x,y,z})
let scheduled = false;

export function queueLeafCheck(dim, loc) {
  if (!on("leaf_decay")) return;
  let m = queued.get(dim.id);
  if (!m) queued.set(dim.id, m = new Map());
  const ck = key(loc.x, loc.y, loc.z);
  if (!m.has(ck)) m.set(ck, { x: loc.x, y: loc.y, z: loc.z });
  if (!scheduled) {
    scheduled = true;
    // wait a moment, so a whole Tree Capitator tree is gone before the leaves are looked at
    system.runTimeout(() => { scheduled = false; runChecks(); }, 10);
  }
}

function runChecks() {
  const work = [...queued.entries()];
  queued.clear();
  for (const [dimId, cells] of work) {
    let dim;
    try { dim = world.getDimension(dimId); } catch { continue; }
    try { system.runJob(checkJob(dim, [...cells.values()])); } catch { }
  }
}

function* checkJob(dim, origins) {
  const cache = new Map();
  const read = (x, y, z) => {
    const k = key(x, y, z);
    if (cache.has(k)) return cache.get(k);
    let v;
    try {
      const b = dim.getBlock({ x, y, z });
      if (b) {
        const id = b.typeId;
        v = isLeaves(id) ? { id, leaf: true, natural: (() => { try { return b.permutation.getState("persistent_bit") === false; } catch { return false; } })() }
          : { id, leaf: false, trunk: isTrunk(id) };
      }
    } catch { }
    cache.set(k, v);
    return v;
  };
  const within = (x, z, r) => origins.some((o) => Math.abs(x - o.x) <= r && Math.abs(z - o.z) <= r);

  // 1. the leaves joined to the broken logs (face to face), within reach
  const leaves = new Map(); // key -> [x,y,z]
  const queue = [];
  for (const o of origins) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const x = o.x + dx, y = o.y + dy, z = o.z + dz, k = key(x, y, z);
      if (leaves.has(k)) continue;
      if (read(x, y, z)?.leaf) { leaves.set(k, [x, y, z]); queue.push([x, y, z]); }
    }
  }
  for (let i = 0; i < queue.length && leaves.size < MAX_LEAVES; i++) {
    const [x, y, z] = queue[i];
    for (const [dx, dy, dz] of F6) {
      const nx = x + dx, ny = y + dy, nz = z + dz, k = key(nx, ny, nz);
      if (leaves.has(k) || !within(nx, nz, SEARCH)) continue;
      if (read(nx, ny, nz)?.leaf) { leaves.set(k, [nx, ny, nz]); queue.push([nx, ny, nz]); }
    }
    if (i % 16 === 15) yield;
  }
  if (!leaves.size) return;
  if (leaves.size >= MAX_LEAVES) return; // too big to be sure; vanilla decay takes over

  // 2. distance from a log through leaves: start at leaves touching a log
  const dist = new Map();
  const bfs = [];
  let n = 0;
  for (const [k, [x, y, z]] of leaves) {
    for (const [dx, dy, dz] of F6) {
      if (read(x + dx, y + dy, z + dz)?.trunk) { dist.set(k, 1); bfs.push([x, y, z]); break; }
    }
    if (++n % 64 === 0) yield;
  }
  for (let i = 0; i < bfs.length; i++) {
    const [x, y, z] = bfs[i];
    const d = dist.get(key(x, y, z));
    if (d >= LEAF_RANGE) continue;
    for (const [dx, dy, dz] of F6) {
      const k = key(x + dx, y + dy, z + dz);
      if (!leaves.has(k) || dist.has(k)) continue;
      dist.set(k, d + 1);
      bfs.push([x + dx, y + dy, z + dz]);
    }
  }

  // 3. natural leaves no log holds fall, a few per tick, in random order
  const fall = [];
  for (const [k, pos] of leaves) if (!dist.has(k) && cache.get(k)?.natural && within(pos[0], pos[2], REACH)) fall.push(pos);
  for (let i = fall.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [fall[i], fall[j]] = [fall[j], fall[i]]; }
  for (let i = 0; i < fall.length; i += PER_TICK) {
    const batch = fall.slice(i, i + PER_TICK);
    system.runTimeout(() => {
      for (const [x, y, z] of batch) {
        try {
          const b = dim.getBlock({ x, y, z });
          if (!b || b.typeId !== cache.get(key(x, y, z))?.id) continue; // changed meanwhile
          if (b.permutation.getState("persistent_bit") !== false) continue;
          dim.runCommand(`fill ${x} ${y} ${z} ${x} ${y} ${z} air destroy`);
        } catch { }
      }
    }, 1 + i / PER_TICK);
  }
}

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  try {
    if (!isTrunk(ev.brokenBlockPermutation.type.id) || !on("leaf_decay")) return;
    queueLeafCheck(ev.block.dimension, ev.block.location);
  } catch { }
});
