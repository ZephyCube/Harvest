// AutoSmelt, part of Harvest (was ZephyCube Ores). Based on Simple AutoSmelt by Rezn1r (https://mcpedl.com/simple-autosmelt/), MIT license.
// 1.4.0: adds /zc:as and a default of "on"; module "autosmelt" turns it all off.
import { world, system, ItemStack, EntityComponentTypes, CommandPermissionLevel, CustomCommandStatus, CustomCommandParamType } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { on } from "./features.js";
import { tagged } from "./style.js";
const configGivenTag = "sas:config_given";
const onTag = "sas_on"; // mirror of the setting as a tag, so other packs (vein miner) can read it
const configDistanceKey = "sas:distance";
const configParticleKey = "sas:particle";
const configToolModeKey = "sas:tool_mode";
const configActivationModeKey = "sas:activation_mode";
const loreLine = '§r§6AutoSmelt';
const oldLoreLine = /^§r\s§cAuto§eSmelt$/; // old branded lore, replaced when seen on a tool
const smeltableOres = [
    "minecraft:copper_ore",
    "minecraft:deepslate_copper_ore",
    "minecraft:iron_ore",
    "minecraft:deepslate_iron_ore",
    "minecraft:gold_ore",
    "minecraft:deepslate_gold_ore",
    "minecraft:ancient_debris",
];
const smeltableBlocks = [
    "minecraft:sand",
    "minecraft:red_sand",
    "minecraft:clay" // the clay block drops clay balls, which smelt into bricks
];
const smeltingBlocks = {
    "minecraft:raw_copper": "minecraft:copper_ingot",
    "minecraft:raw_iron": "minecraft:iron_ingot",
    "minecraft:raw_gold": "minecraft:gold_ingot",
    "minecraft:ancient_debris": "minecraft:netherite_scrap",
    "minecraft:sand": "minecraft:glass",
    "minecraft:red_sand": "minecraft:glass",
    "minecraft:clay_ball": "minecraft:brick"
}
// main.js (2x drops) listens here: when a smelted item replaces an item entity, the new entity must keep the old one's
// "already handled" state, or it would be doubled again (4x drops) or a stack that was lying there would be doubled.
const smeltListeners = [];
export function onSmelted(fn) { smeltListeners.push(fn); }
// What each smeltable block drops, and the most of it one block gives. AutoSmelt only smelts that item, only as much as
// the broken blocks can give (twice that, for 2x drops), and never items that were lying there before the break: it is
// not a free furnace for stacks thrown on the ground.
const DROP_OF = {
    "minecraft:copper_ore": "minecraft:raw_copper", "minecraft:deepslate_copper_ore": "minecraft:raw_copper",
    "minecraft:iron_ore": "minecraft:raw_iron", "minecraft:deepslate_iron_ore": "minecraft:raw_iron",
    "minecraft:gold_ore": "minecraft:raw_gold", "minecraft:deepslate_gold_ore": "minecraft:raw_gold",
    "minecraft:ancient_debris": "minecraft:ancient_debris",
    "minecraft:sand": "minecraft:sand", "minecraft:red_sand": "minecraft:red_sand", "minecraft:clay": "minecraft:clay_ball",
};
const MAX_DROP = {
    "minecraft:raw_copper": 20, "minecraft:raw_iron": 4, "minecraft:raw_gold": 4, "minecraft:ancient_debris": 1,
    "minecraft:sand": 1, "minecraft:red_sand": 1, "minecraft:clay_ball": 4,
};
const DROP_RADIUS = 3;           // drops appear at the block
const delayedSmeltTicks = [2, 6]; // drops that show up after the break event

// block ids -> how many of each dropped item may still be smelted
function budgetFor(blockIds) {
    const budget = new Map();
    for (const id of blockIds) {
        const drop = DROP_OF[id];
        if (drop) budget.set(drop, (budget.get(drop) ?? 0) + 2 * MAX_DROP[drop]);
    }
    return budget;
}

function smeltNearbyDrops(player, dimension, location, maxDistance, skip, budget) {
    const nearbyItem = dimension.getEntities({
        type: "minecraft:item",
        location,
        maxDistance
    });
    for (const itemEntity of nearbyItem) {
        try {
            if (!itemEntity.isValid)
                continue;
            const itemComponent = itemEntity.getComponent(EntityComponentTypes.Item);
            if (!itemComponent)
                continue;
            const typeId = itemComponent.itemStack.typeId;
            const smeltedTypeId = smeltingBlocks[typeId];
            if (!smeltedTypeId || skip.has(itemEntity.id))
                continue;
            const amount = itemComponent.itemStack.amount;
            const n = Math.min(amount, budget.get(typeId) ?? 0);
            if (n <= 0)
                continue;
            budget.set(typeId, budget.get(typeId) - n);
            const smeltedItem = new ItemStack(smeltedTypeId, n);
            const itemLoc = itemEntity.location;
            const oldId = itemEntity.id;
            const rest = amount > n ? itemComponent.itemStack.clone() : undefined;
            itemEntity.remove();
            if (rest) { // a merged stack bigger than the budget: the rest stays as it was
                rest.amount = amount - n;
                const left = dimension.spawnItem(rest, itemLoc);
                if (left) { skip.add(left.id); for (const fn of smeltListeners) { try { fn(oldId, left.id); } catch { } } }
            }
            const spawned = dimension.spawnItem(smeltedItem, itemLoc);
            if (spawned) for (const fn of smeltListeners) { try { fn(oldId, spawned.id); } catch { } }
            dimension.playSound("fire.fire", itemLoc, { volume: 0.5, pitch: 1.0 });
            if (isParticleEnabled(player)) {
                dimension.spawnParticle("minecraft:lava_particle", itemLoc);
            }
            dimension.spawnEntity("minecraft:xp_orb", itemLoc);
        } catch { }
    }
}
function scheduleDelayedSmelt(player, dimension, location, maxDistance, skip, budget) {
    for (const delay of delayedSmeltTicks) {
        system.runTimeout(() => {
            try {
                if (!player.isValid || !on("autosmelt") || !isSmeltEnabled(player))
                    return;
                smeltNearbyDrops(player, dimension, location, maxDistance, skip, budget);
            } catch { }
        }, delay);
    }
}

function isSmeltEnabled(player) {
    // on unless the player turned it off (settings from before the split are not kept, so the default is on)
    return player.getDynamicProperty("sas:enabled") !== false;
}
function setSmeltEnabled(player, enabled) {
    player.setDynamicProperty("sas:enabled", enabled);
    syncTag(player);
}
function syncTag(player) {
    try {
        const want = isSmeltEnabled(player);
        if (want && !player.hasTag(onTag)) player.addTag(onTag);
        else if (!want && player.hasTag(onTag)) player.removeTag(onTag);
    } catch { }
}
function isParticleEnabled(player) {
    const particle = player.getDynamicProperty(configParticleKey);
    return particle !== false; // default to true
}
function getToolMode(player) {
    const mode = player.getDynamicProperty(configToolModeKey);
    if (mode === "pickaxe" || mode === "shovel" || mode === "both") {
        return mode;
    }
    return "both"; // default to any
}
function getActivationMode(player) {
    const mode = player.getDynamicProperty(configActivationModeKey);
    if (mode === "sneak" || mode === "stand" || mode === "any") {
        return mode;
    }
    return "any"; // default to any
}
function addPickaxeLore(player) {
    const itemComponent = player.getComponent(EntityComponentTypes.Inventory);
    for (let i = 0; i < itemComponent.container.size; i++) {
        const item = itemComponent.container.getItem(i);
        if (item && item.typeId.endsWith("_pickaxe")) {
            const lore = item.getLore();
            const next = lore.filter((l) => !oldLoreLine.test(l));
            const changed = next.length !== lore.length;
            if (!next.includes(loreLine)) next.push(loreLine);
            if (changed || next.length !== lore.length) {
                item.setLore(next);
                itemComponent.container.setItem(i, item);
            }
        }
    }
}
function addShovelLore(player) {
    const itemComponent = player.getComponent(EntityComponentTypes.Inventory);
    for (let i = 0; i < itemComponent.container.size; i++) {
        const item = itemComponent.container.getItem(i);
        if (item && item.typeId.endsWith("_shovel")) {
            const lore = item.getLore();
            const next = lore.filter((l) => !oldLoreLine.test(l));
            const changed = next.length !== lore.length;
            if (!next.includes(loreLine)) next.push(loreLine);
            if (changed || next.length !== lore.length) {
                item.setLore(next);
                itemComponent.container.setItem(i, item);
            }
        }
    }
}
system.runInterval(() => {
    if (!on("autosmelt")) return;
    for (const player of world.getPlayers()) {
        if (isSmeltEnabled(player)) {
            const toolMode = getToolMode(player);
            if (toolMode === "pickaxe" || toolMode === "both" || toolMode === "any") {
                addPickaxeLore(player);
            }
            if (toolMode === "shovel" || toolMode === "both" || toolMode === "any") {
                addShovelLore(player);
            }
        }
    }
}, 5);
world.afterEvents.playerSpawn.subscribe((event) => {
    if (!on("autosmelt")) return;
    const initialSpawn = event.initialSpawn;
    const player = event.player;
    syncTag(player);
    const hasConfigTag = player.hasTag(configGivenTag);
    if (initialSpawn && !hasConfigTag) {
        setSmeltEnabled(event.player, true);
        // Give the config item on first spawn
        const configItem = new ItemStack("sas:config", 1);
        configItem.keepOnDeath = true;
        system.run(() => {
            player.dimension.spawnItem(configItem, player.location);
            player.addTag(configGivenTag);
        });
        const givenMessage = {
            rawtext: [
                { translate: "item.sas:config.given" }
            ]
        };
        player.sendMessage(tagged(givenMessage));
    }
});
// item entities lying near a smeltable block just before it breaks ("player:dimension:x,y,z" -> ids)
const lying = new Map();
const lyingKey = (player, block) => `${player.id}:${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;
world.beforeEvents.playerBreakBlock.subscribe((event) => {
    try {
        const { player, block } = event;
        if (!on("autosmelt") || !DROP_OF[block.typeId])
            return;
        const ids = new Set(block.dimension.getEntities({ type: "minecraft:item", location: block.location, maxDistance: DROP_RADIUS + 3 }).map((e) => e.id));
        if (lying.size > 200) lying.clear();
        lying.set(lyingKey(player, block), ids);
    } catch { }
});
world.afterEvents.playerBreakBlock.subscribe((event) => {
    const { player, block, brokenBlockPermutation } = event;
    if (!on("autosmelt") || !isSmeltEnabled(player))
        return;
    // Check activation mode
    const activationMode = getActivationMode(player);
    const isSneaking = player.isSneaking;
    if (activationMode === "sneak" && !isSneaking)
        return;
    if (activationMode === "stand" && isSneaking)
        return;
    const blockTypeId = brokenBlockPermutation.type.id;
    const isOre = smeltableOres.includes(blockTypeId);
    const isSmeltableBlock = smeltableBlocks.includes(blockTypeId);
    if (!isOre && !isSmeltableBlock)
        return;
    // Get config data 
    //  sas:distance - max distance to smelt
    let maxDistance = player.getDynamicProperty(configDistanceKey);
    if (typeof maxDistance !== "number" || isNaN(maxDistance) || maxDistance < 0) {
        maxDistance = 5; // default distance
    }
    const playerPos = player.location;
    const blockPos = block.location;
    // the tool as it was when the block broke (a pickaxe that broke on this block is gone from the hand afterwards)
    let heldItem = event.itemStackBeforeBreak;
    if (!heldItem) {
        try { heldItem = player.getComponent(EntityComponentTypes.Inventory).container.getItem(player.selectedSlotIndex); } catch { }
    }
    const toolMode = getToolMode(player);
    // Check tool type based on block type and tool mode
    if (isOre) {
        if (!heldItem || !(heldItem.typeId.endsWith("_pickaxe") || heldItem.typeId.endsWith("_hammer")))
            return; // hammers (Harvest Hammers) count as pickaxes
        if (toolMode === "shovel")
            return; // pickaxe disabled
    }
    else if (isSmeltableBlock) {
        if (!heldItem || !heldItem.typeId.endsWith("_shovel"))
            return;
        if (toolMode === "pickaxe")
            return; // shovel disabled
    }
    const dx = playerPos.x - blockPos.x;
    const dy = playerPos.y - blockPos.y;
    const dz = playerPos.z - blockPos.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance > maxDistance + 1)
        return;
    const key = lyingKey(player, block);
    const skip = lying.get(key);
    lying.delete(key);
    if (!skip)
        return;
    const budget = budgetFor([blockTypeId]);
    const at = { x: blockPos.x, y: blockPos.y, z: blockPos.z };
    const radius = Math.min(maxDistance, DROP_RADIUS);
    smeltNearbyDrops(player, block.dimension, at, radius, skip, budget);
    scheduleDelayedSmelt(player, block.dimension, at, radius, skip, budget);
});
const configComponent = {
    onUse: (event, params) => {
        const player = event.source;
        const item = event.itemStack;
        // get curr config values
        const isSmeltEnabledValue = isSmeltEnabled(player);
        const isParticleEnabledValue = isParticleEnabled(player);
        const toolModeValue = getToolMode(player);
        const activationModeValue = getActivationMode(player);
        let distanceValue = player.getDynamicProperty(configDistanceKey);
        if (typeof distanceValue !== "number" || isNaN(distanceValue) || distanceValue < 0) {
            distanceValue = 5; // default distance
        }
        const form = new ModalFormData()
            .title("§lAutoSmelt")
            .label("§r§7Configure your AutoSmelt settings below.§r")
            .divider()
            .toggle("Enable AutoSmelt", { defaultValue: isSmeltEnabledValue })
            .toggle("Enable Particles", { defaultValue: isParticleEnabledValue })
            .dropdown("Tool Mode", ["Pickaxe", "Shovel", "Both"], { defaultValueIndex: toolModeValue === "pickaxe" ? 0 : toolModeValue === "shovel" ? 1 : 2 })
            .dropdown("Activation Mode", ["Sneak", "Stand", "Any"], { defaultValueIndex: activationModeValue === "sneak" ? 0 : activationModeValue === "stand" ? 1 : 2 })
            .slider("Max Smelt Distance", 1, 20, { defaultValue: distanceValue });
        form.show(player).then((response) => {
            if (response.canceled) {
                player.sendMessage(tagged("§7Configuration canceled."));
                return;
            }
            const [label, divider, smeltEnabledResp, particleEnabledResp, toolModeResp, activationModeResp, distanceResp] = response.formValues;
            setSmeltEnabled(player, smeltEnabledResp);
            player.setDynamicProperty(configParticleKey, particleEnabledResp);
            const toolModeStr = toolModeResp === 0 ? "pickaxe" : toolModeResp === 1 ? "shovel" : toolModeResp === 2 ? "both" : "any";
            player.setDynamicProperty(configToolModeKey, toolModeStr);
            const activationModeStr = activationModeResp === 0 ? "sneak" : activationModeResp === 1 ? "stand" : "any";
            player.setDynamicProperty(configActivationModeKey, activationModeStr);
            player.setDynamicProperty(configDistanceKey, distanceResp);
            const savedMessage = {
                rawtext: [
                    { translate: "item.sas:config.saved" }
                ]
            };
            player.sendMessage(tagged(savedMessage));
        });
        return true;
    }
};
system.beforeEvents.startup.subscribe((init) => {
    init.itemComponentRegistry.registerCustomComponent("sas:config_component", configComponent);
    const run = (origin, arg) => {
        if (!on("autosmelt")) return { status: CustomCommandStatus.Failure, message: "AutoSmelt is turned off by staff." };
        const player = origin.sourceEntity;
        if (!player || player.typeId !== "minecraft:player") return { status: CustomCommandStatus.Failure, message: "Players only." };
        const a = String(arg ?? "").toLowerCase();
        let state = isSmeltEnabled(player);
        if (a === "on") state = true;
        else if (a === "off") state = false;
        else if (a === "status") { /* no change */ }
        else if (a === "") state = !state;
        else return { status: CustomCommandStatus.Failure, message: "Use /zc:as, /zc:as on, /zc:as off or /zc:as status. More settings: use the AutoSmelt Config item." };
        system.run(() => {
            try {
                if (a !== "status") setSmeltEnabled(player, state);
                player.sendMessage(tagged(`AutoSmelt is §p${state ? "on" : "off"}§f.`));
            } catch { }
        });
        return { status: CustomCommandStatus.Success };
    };
    init.customCommandRegistry.registerCommand({
        name: "zc:as",
        description: "AutoSmelt: toggle on/off (or on, off, status)",
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
        optionalParameters: [{ name: "state", type: CustomCommandParamType.String }],
    }, run);
});

// Called by main.js for the 8 extra blocks a hammer (Harvest Hammers pack) breaks and the extra ores Vein Miner breaks:
// same rules as a pickaxe break. radius: how far around location to look.
// before: ids of item entities that were lying there before the extra blocks broke.
export function smeltAfterHammer(player, dimension, location, blockIds, radius = 3, before = []) {
    if (!on("autosmelt") || !isSmeltEnabled(player))
        return;
    const activationMode = getActivationMode(player);
    if (activationMode === "sneak" && !player.isSneaking)
        return;
    if (activationMode === "stand" && player.isSneaking)
        return;
    if (getToolMode(player) === "shovel")
        return;
    if (!blockIds.some((id) => smeltableOres.includes(id)))
        return;
    const skip = new Set(Array.isArray(before) ? before : []);
    const budget = budgetFor(blockIds);
    for (const delay of [1, 3, 8]) {
        system.runTimeout(() => {
            try { if (player.isValid) smeltNearbyDrops(player, dimension, { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 }, radius, skip, budget); } catch { }
        }, delay);
    }
}
