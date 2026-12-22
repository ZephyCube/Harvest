<p align="center"><img src="logo.png" alt="ZephyCube" width="160"></p>

# Harvest v1.14.3

Extra ore veins (about double the vanilla amount) in the Overworld and Nether, double ore drops (not with Silk Touch), AutoSmelt, Vein Miner, Tree Capitator, fast leaf decay and auto-replant. No Beta APIs.

> [!NOTE]
> This add-on is built for, and tuned specifically for, [WhitemaneSMP](https://whitemane.fun/). Every feature is a separate module: run `/zc:harvest` to open a menu where you can turn off anything you do not need (or use `/zc:harvest <module> off`).

**Credit:** the AutoSmelt part is based on Simple AutoSmelt by Rezn1r (MIT, https://mcpedl.com/simple-autosmelt/).

Chat messages from this add-on read `[!] Message` (no add-on name in front, since 1.14.0).

## Install

Download `Harvest-v1.14.3-BP.mcaddon` (behavior pack) and `Harvest-v1.14.3-RP.mcaddon` (resource pack) from the Releases page and open both. Or install by hand: copy the `Harvest` folder into your world's `behavior_packs` folder and `Harvest-RP` into `resource_packs`, then add each pack's `uuid` and `version` (from its `manifest.json`) to the world's `world_behavior_packs.json` / `world_resource_packs.json`. Optional: `Harvest-v1.14.3-Hammers.mcaddon` (or the `Harvest-Hammers` folder in `behavior_packs`) adds Simple Hammers; remove it to remove the hammers and their recipes. Optional: `Harvest-v1.14.3-AntiXray.mcaddon` (or the `Harvest-AntiXray` folder in `resource_packs`) turns Anti-Xray on; remove it to turn it off. Needs Minecraft 1.26.70 or newer (since 1.12.0), `@minecraft/server` 2.8.0 and `@minecraft/server-ui` 2.4.0.

## Land claims
With the ZephyCube build of AdminTools installed, Vein Miner, Tree Capitator and hammers leave the extra blocks inside claims you cannot break in (since 1.14.1). Without it they behave as before. Vein Miner, Tree Capitator and hammers also leave the extra blocks beyond the world border (Border 1.7.4 or newer, `build` on) and in no-building safezones (Combatlog 1.8.2 or newer).

## Features (switches)
`/zc:harvest` opens a menu of categories (More ores, Double drops, Tools, Farming); pick one to get an On and an Off button side by side for each switch, applied as soon as you tap (from the console it lists them); `/zc:harvest <switch> on|off` also works. Saved in the world. The menu also shows up in the Essentials `/zc:modules` menu (when Essentials is installed). **With Essentials installed, `/zc:harvest` is switched off** (it answers with a pointer): use `/zc:modules Harvest` for the menu and `/zc:modules Harvest <module> on|off` instead.

| Menu name | Switch | Default | What it does |
| --- | --- | --- | --- |
| 2x ores: Overworld | `ores_overworld` | off | Tops up Overworld chunks within 3 chunks of players, once per chunk, with extra veins in natural stone/deepslate: coal 20, iron 14, copper 8, gold 3, redstone 6, lapis 2, diamond 3 per chunk (about double the vanilla amount). Done chunks are saved, so old land gets the same ore. From y 55 up, stone that touches air is left alone, so visible walls of stone builds do not get ore |
| 2x ores: Nether | `ores_nether` | off | The same in the Nether, in netherrack: Nether quartz 16, Nether gold 10 per chunk |
| 2x ancient debris: Nether | `debris_nether` | off | One large and one small ancient debris vein per Nether chunk, like vanilla, in netherrack, basalt and blackstone |
| 2x ore drops: Overworld | `drops_overworld` | off | Ores broken by a player in the Overworld (and the End) drop twice (not with Silk Touch, not in creative, never more extra than the ore itself can drop, so stacks thrown next to it are not all doubled) |
| 2x ore drops: Nether | `drops_nether` | off | The same in the Nether |
| 2x ore drops: ancient debris | `drops_debris` | off | Ancient debris broken by a player drops twice (with or without Silk Touch, since debris always drops itself; not in creative). Only debris the world generated counts: debris a player placed is remembered (world properties `wo:pd:*`) and never doubles, so placing and mining it again is not a dupe. A piston moving placed debris keeps it marked. Works with AutoSmelt (both pieces become netherite scrap) and with hammers |
| AutoSmelt | `autosmelt` | off | Ore, sand, red sand and clay drops are smelted automatically for players who have it on; `/zc:as`, the config item, lore on pickaxes and shovels. Only about as much as the broken blocks can drop is smelted, and stacks already lying there are left alone |
| Vein Miner | `vein_miner` | off | Sneak while mining an ore with a pickaxe that can harvest it, and the connected ores of the same kind break too (up to 64; stone and deepslate variants count as one kind). Silk Touch, Fortune and Unbreaking work and every block costs durability. The extra ores get 2x drops and AutoSmelt like a normal break. Each player can turn it off for themselves with `/zc:vm` |
| Tree Capitator | `tree_capitator` | off | Chopping a log with an axe fells the logs of the same kind connected to it, at or above it (up to 192, within 8 blocks sideways). Only natural trees: the logs must touch leaves the world grew, so builds made of logs are safe. Sneak to chop one log only. Every log costs durability. Each player can turn it off for themselves with `/zc:tc` |
| Tree Capitator replants | `tree_replant` | off | After Tree Capitator fells a tree, a sapling of the same kind (a fungus for crimson and warped stems, a propagule for mangrove) is planted where the chopped log and any felled log beside it at that height stood, if the ground under it can grow one: a 2x2 trunk gets four. Chopping the middle of a trunk plants nothing. The sapling is free |
| Fast leaf decay | `leaf_decay` | off | After a player breaks a log (by hand or a whole tree with Tree Capitator), the natural leaves that no log holds any more (more than 6 leaves away from a log, like vanilla) fall within about two seconds instead of over minutes, dropping saplings, sticks and apples as usual. Only leaves within 6 blocks (sideways) of a broken log; the rest decay the vanilla way. Leaves a player placed never decay |
| Auto-replant | `replant` | off | Breaking a fully grown crop (wheat, carrots, potatoes, beetroot, Nether wart, cocoa) plants it again. The seed comes from the drops, or from your inventory if none dropped; with no seed the spot stays empty. Sneak to break a crop without replanting. Not in creative. A break that a claim or safezone cancels is not replanted |

Harvest was called ZephyCube Ores before 1.8.0. The pack ids did not change, so updating keeps every setting and saved chunk, and `/zc:oresmodules` still works as the old name of `/zc:harvest`.

Since 1.14.0 every switch starts off on new worlds, and worlds that have not saved their switches yet also start with all of them off: turn on what you want in `/zc:harvest`.

Worlds from 1.5.0 to 1.7.0 keep their settings: the old `veins` and `double_drops` switches and the dimension switches are moved over once, with the same effect.

## Hammers (optional pack)
`Harvest-Hammers` is Simple Hammers by Salas: stone, copper, iron, golden, diamond and netherite hammers (crafted like pickaxes with a full top row) that break the 3x3x1 area around the mined block, facing the player.
* Silk Touch, Fortune and Unbreaking work. Works in creative too (no wear, no drops).
* The extra 8 blocks never include containers (chests, shulker boxes, furnaces, hoppers...), spawners, vaults, reinforced deepslate, budding amethyst, infested or suspicious blocks.
* All 9 blocks get 2x ore drops and AutoSmelt like a pickaxe break (the hammer pack reports the extra 8 blocks to Harvest with the script event `zc:hammer_mined`). AutoSmelt counts a hammer as a pickaxe.
* On or off: add the pack to the world to have hammers; remove it and the hammers and their recipes are gone (a script cannot remove a recipe, so they are a pack of their own). It needs the Harvest resource pack for its textures and names.

## Anti-Xray (optional resource pack)
`Harvest-AntiXray` forces stone, deepslate, netherrack, ores, dirt, sand, gravel, logs, calcite, packed ice, blue ice, snow and other natural blocks to render as solid blocks, so X-ray resource packs cannot see through them. Based on Anti Xray by PPYGaming (stairs, slabs, walls, moss carpet and sulfur spikes are left out because they would render as full blocks).

It is a resource pack, so the server cannot switch it on or off with a command: add the pack to the world to turn Anti-Xray on, remove it to turn it off. It does not need the other Harvest packs.

## Turn AutoSmelt on or off (players)
* `/zc:as` toggles it. `/zc:as on`, `/zc:as off`, `/zc:as status`. Everyone can use it. (`/as` may work too if no other pack has that command.)
* Or use the AutoSmelt Config item.

## Items and recipes
| Item | Recipe | Use |
| --- | --- | --- |
| `sas:config` (AutoSmelt Config), recipe `zc:autosmelt_config` | iron ingot x4 around cobblestone, crafting table | Opens the settings: on/off, particles, tool mode (pickaxe, shovel, both), activation (always, only sneaking, only standing), distance (1 to 20 blocks). Given once on first join |

## Commands
| Command | Who | Use |
| --- | --- | --- |
| `/zc:as [on\|off\|status]` | everyone | Your AutoSmelt on or off |
| `/zc:vm [on\|off\|status]` | everyone | Your Vein Miner on or off |
| `/zc:tc [on\|off\|status]` | everyone | Your Tree Capitator on or off |
| `/zc:harvest [switch] [on\|off]` (old name `/zc:oresmodules`) | operators | Open the switches menu (categories: More ores, Double drops, Tools, Farming; then the switches), or turn one switch on or off (off while Essentials is installed: use `/zc:modules Harvest`) |

## Tags
| Tag | Effect |
| --- | --- |
| `sas:config_given` | Set once the config item was handed out on first join |
| `sas_on` | Set while AutoSmelt is on for the player (the vein miner in BedrockEssentials reads it) |

## Staff log
Staff actions (switches turned on or off (menu or command)) are sent to Essentials as the `zc:audit` script event, so they show up as STAFF lines in its logs viewer and, with its `console` module on, in the server console and ContentLog file. Without Essentials the pack writes the same line to the server console itself (`[Harvest] STAFF <who> ...`).

## Storage
World properties `wo:r:<rx>:<rz>`, `wo:rn:<rx>:<rz>` and `wo:rd:<rx>:<rz>` (done chunks: Overworld, Nether, ancient debris; each switch has its own list, so turning one on later still tops up old land), `wo:modules` (switches), `wo:pd:<dim>:<rx>:<rz>` (ancient debris placed by players); per-player properties `sas:*` (AutoSmelt), `hv:vein_miner` and `hv:tree_capitator` (set to false when a player turned that feature off).

## License

MIT, see `LICENSE`. AutoSmelt is based on Simple AutoSmelt by Rezn1r (MIT); the notice is kept in `Harvest/scripts/smelt.js`.
