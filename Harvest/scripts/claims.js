// Land claims (AdminTools). Vein Miner and Tree Capitator break extra blocks by script, which claim protection
// never sees, so they ask first. The AdminTools side is scripts/zc-compat.js in the ZephyCube AdminTools build:
//   zc:claimcheck_ping  -> zc:claimcheck_ready                            is it there?
//   zc:claimcheck {i, p: player id, d: dimension id, a: action, b: [[x,y,z]]} -> zc:claimcheck_reply {i, ok: "1101"}
// Script events answer a few ticks later, never in the same tick. Without that AdminTools build nothing is asked.
// The Border and Combatlog (build safezones) answer the same way on events of their own; each says its name:
//   zc:breakcheck_ping -> zc:breakcheck_ready (message = name)
//   zc:breakcheck {same as above} -> zc:breakcheck_reply {i, from: name, ok: "1101"}
// A block is broken only when everyone who was asked says yes.
import { system, ScriptEventSource } from "@minecraft/server";

const ME = "hv";    // prefix of this pack's request ids (Harvest Hammers asks on the same events)
const BATCH = 60;    // positions per message (script event messages are limited to 2048 characters)
const TIMEOUT = 40;  // ticks; no answer then = treat the blocks as claimed
let present = false;
const others = new Set(); // names of the packs that answer zc:breakcheck
let seq = 0;
const waiting = new Map(); // id -> function(who answers, ok string)

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.sourceType !== ScriptEventSource.Server) return; // only scripts, never /scriptevent
  if (ev.id === "zc:claimcheck_ready") { present = true; return; }
  if (ev.id === "zc:breakcheck_ready") { if (ev.message) others.add(ev.message); return; }
  if (ev.id !== "zc:claimcheck_reply" && ev.id !== "zc:breakcheck_reply") return;
  try {
    const m = JSON.parse(ev.message);
    waiting.get(m.i)?.(ev.id === "zc:claimcheck_reply" ? "" : m.from, m.ok);
  } catch { }
}, { namespaces: ["zc"] });

const ping = () => { for (const id of ["zc:claimcheck_ping", "zc:breakcheck_ping"]) { try { system.sendScriptEvent(id, ""); } catch { } } };
system.run(ping);
system.runTimeout(ping, 100);

// then(allowed): the blocks of the list that the player may break. Called at once when there is nobody to ask.
export function withAllowed(player, dim, blocks, then) {
  if ((!present && !others.size) || !blocks.length) { then(blocks); return; }
  const allowed = [];
  const ask = (from) => {
    if (from >= blocks.length) { then(allowed); return; }
    const part = blocks.slice(from, from + BATCH);
    const id = `${ME}${seq++}`;
    const open = new Set(others); // still to answer ("" = AdminTools)
    if (present) open.add("");
    const no = new Set();         // indexes somebody said no to
    const finish = () => {
      if (!waiting.delete(id)) return;
      system.clearRun(timer);
      if (!open.size) part.forEach((b, i) => { if (!no.has(i)) allowed.push(b); }); // no answer = protected
      try { ask(from + BATCH); } catch { }
    };
    waiting.set(id, (who, ok) => {
      if (!open.delete(who)) return;
      part.forEach((_, i) => { if (ok?.[i] !== "1") no.add(i); });
      if (!open.size) finish();
    });
    const timer = system.runTimeout(finish, TIMEOUT);
    try {
      const msg = JSON.stringify({
        i: id, p: player.id, d: dim.id, a: "break",
        b: part.map((b) => [b.location.x, b.location.y, b.location.z]),
      });
      if (present) system.sendScriptEvent("zc:claimcheck", msg);
      if (others.size) system.sendScriptEvent("zc:breakcheck", msg);
    } catch { finish(); }
  };
  ask(0);
}
