// Land claims (AdminTools). Vein Miner and Tree Capitator break extra blocks by script, which claim protection
// never sees, so they ask first. The AdminTools side is scripts/zc-compat.js in the ZephyCube AdminTools build:
//   zc:claimcheck_ping  -> zc:claimcheck_ready                            is it there?
//   zc:claimcheck {i, p: player id, d: dimension id, a: action, b: [[x,y,z]]} -> zc:claimcheck_reply {i, ok: "1101"}
// Script events answer a few ticks later, never in the same tick. Without that AdminTools build nothing is asked.
import { system, ScriptEventSource } from "@minecraft/server";

const ME = "hv";    // prefix of this pack's request ids (Harvest Hammers asks on the same events)
const BATCH = 60;    // positions per message (script event messages are limited to 2048 characters)
const TIMEOUT = 40;  // ticks; no answer then = treat the blocks as claimed
let present = false;
let seq = 0;
const waiting = new Map(); // id -> function(ok string or undefined)

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.sourceType !== ScriptEventSource.Server) return; // only scripts, never /scriptevent
  if (ev.id === "zc:claimcheck_ready") { present = true; return; }
  if (ev.id !== "zc:claimcheck_reply") return;
  try {
    const m = JSON.parse(ev.message);
    waiting.get(m.i)?.(m.ok);
  } catch { }
}, { namespaces: ["zc"] });

const ping = () => { try { system.sendScriptEvent("zc:claimcheck_ping", ""); } catch { } };
system.run(ping);
system.runTimeout(ping, 100);

// then(allowed): the blocks of the list that the player may break. Called at once when there are no claims to ask.
export function withAllowed(player, dim, blocks, then) {
  if (!present || !blocks.length) { then(blocks); return; }
  const allowed = [];
  const ask = (from) => {
    if (from >= blocks.length) { then(allowed); return; }
    const part = blocks.slice(from, from + BATCH);
    const id = `${ME}${seq++}`;
    const done = (ok) => {
      if (!waiting.delete(id)) return;
      system.clearRun(timer);
      try {
        part.forEach((b, i) => { if (ok?.[i] === "1") allowed.push(b); });
        ask(from + BATCH);
      } catch { }
    };
    waiting.set(id, done);
    const timer = system.runTimeout(() => done(undefined), TIMEOUT);
    try {
      system.sendScriptEvent("zc:claimcheck", JSON.stringify({
        i: id, p: player.id, d: dim.id, a: "break",
        b: part.map((b) => [b.location.x, b.location.y, b.location.z]),
      }));
    } catch { done(undefined); }
  };
  ask(0);
}
