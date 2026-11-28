// Checks data/digimon.json for mistakes. Run: node tools/validate.mjs
import { readFileSync } from "node:fs";
import { RULES } from "../js/rules.js";

const file = new URL("../data/digimon.json", import.meta.url);
const list = JSON.parse(readFileSync(file, "utf8"));
const ids = new Set();
const errors = [];
const warns = [];

for (const d of list) {
  if (!d.id || !/^[a-z0-9-]+$/.test(d.id)) errors.push(`bad id: ${d.id}`);
  if (ids.has(d.id)) errors.push(`duplicate id: ${d.id}`);
  ids.add(d.id);
  if (!(d.stage in RULES.stageRank)) errors.push(`${d.id}: unknown stage "${d.stage}"`);
}
const byId = new Map(list.map((d) => [d.id, d]));
for (const d of list) {
  for (const p of d.evolvesFrom || []) {
    if (!byId.has(p)) { errors.push(`${d.id}: evolvesFrom "${p}" doesn't exist`); continue; }
    if (RULES.stageRank[byId.get(p).stage] > RULES.stageRank[d.stage]) warns.push(`${p} (${byId.get(p).stage}) -> ${d.id} (${d.stage}) goes down a stage; fine only for special cases`);
  }
  if (!Object.keys(d.req || {}).length && (d.evolvesFrom || []).length) warns.push(`${d.id}: has parents but no requirements entered`);
}
const noEdges = list.filter((d) => !(d.evolvesFrom || []).length && !list.some((o) => (o.evolvesFrom || []).includes(d.id)));
if (noEdges.length) warns.push(`${noEdges.length} Digimon aren't connected to anything: ${noEdges.map((d) => d.id).join(", ")}`);

console.log(`${list.length} Digimon, ${list.filter((d) => d.verified).length} marked verified`);
warns.forEach((w) => console.log("warn:", w));
errors.forEach((e) => console.log("ERROR:", e));
process.exit(errors.length ? 1 : 0);
