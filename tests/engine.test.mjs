import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildGraph, findPath, planRoute, planMoves, movesFor, reach, nearest, presetTargets } from "../js/engine.js";
import { renderFlow, idsAround } from "../js/flowchart.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok -", name); };

// Fixture with ABI + INT gates, mirroring the Ladydevimon -> Lilithmon example.
const fx = buildGraph([
  { id: "a", name: "A", stage: "Rookie", attribute: "Dark", type: "Virus", evolvesFrom: [], req: {} },
  { id: "b", name: "B", stage: "Champion", attribute: "Dark", type: "Virus", evolvesFrom: ["a"], req: { level: 20 },
    moves: [{ name: "Early Skill", level: 10, source: "native" }] },
  { id: "c", name: "C", stage: "Ultimate", attribute: "Dark", type: "Virus", evolvesFrom: ["b"], req: { level: 40, abi: 20 },
    moves: [{ name: "Late Skill", level: 30, source: "native" }] },
  { id: "d", name: "D", stage: "Mega", attribute: "Dark", type: "Virus", evolvesFrom: ["c"], req: { level: 60, int: 300, abi: 60 } },
  { id: "x", name: "X", stage: "Ultimate", attribute: "Fire", type: "Data", evolvesFrom: ["b"], req: {},
    moves: [{ name: "Early Skill", level: 12, source: "inherited" }] },
]);

test("graph links both directions", () => {
  assert.deepEqual(fx.children.get("a"), ["b"]);
  assert.deepEqual(fx.parents.get("c"), ["b"]);
  assert.deepEqual([...reach(fx, "d", "up")].sort(), ["a", "b", "c"]);
  assert.deepEqual([...reach(fx, "a", "down")].sort(), ["b", "c", "d", "x"]);
});

test("findPath goes forward and back (via devolve)", () => {
  assert.equal(findPath(fx, "a", "d").length, 3);
  const sideways = findPath(fx, "x", "c"); // devolve x->b, digivolve b->c
  assert.deepEqual(sideways.map((s) => s.type), ["devolve", "digivolve"]);
  assert.equal(findPath(fx, "a", "x", { allowDevolve: false }).length, 2);
});

test("ABI farming loops are inserted when ABI is too low", () => {
  const r = planRoute(fx, "a", "d", { startAbi: 0, loopLevel: 50 });
  assert.ok(r.ok);
  const farms = r.steps.filter((s) => s.type === "farm");
  assert.ok(farms.length >= 1, "expected at least one farm step");
  assert.ok(r.abiEnd >= 60, `ABI ${r.abiEnd} should reach d's requirement`);
  // every digivolve step must have enough ABI at that moment
  let abi = 0;
  for (const s of r.steps) {
    if (s.type === "farm") abi = s.abiAfter;
    if (s.type === "devolve") abi += s.abiGain;
    if (s.type === "digivolve") assert.ok(abi >= (s.req.abi || 0), `ABI ${abi} < ${s.req.abi} for ${s.to}`);
  }
});

test("training requirements (INT) are reported", () => {
  const r = planRoute(fx, "a", "d", { startAbi: 100 });
  assert.equal(r.statNeeds.int, 300);
  assert.equal(r.statNeeds.level, 60);
  assert.equal(r.steps.filter((s) => s.type === "farm").length, 0);
  assert.equal(r.trainBudget, 100);
});

test("unreachable and unknown inputs fail politely", () => {
  assert.equal(planRoute(fx, "a", "nope").ok, false);
  const iso = buildGraph([...fx.list, { id: "z", name: "Z", stage: "Rookie", attribute: "Fire", type: "Data", evolvesFrom: [], req: {} }]);
  assert.equal(planRoute(iso, "a", "z").ok, false);
});

test("move planner finds a route and learn levels", () => {
  const m = movesFor(fx, "c");
  assert.ok(m.has("Early Skill") && m.has("Late Skill"));
  const p = planMoves(fx, "c", ["Early Skill", "Late Skill"]);
  assert.ok(p.ok);
  assert.deepEqual(p.route, ["b", "c"]);
  assert.deepEqual(p.levelUps.map((l) => [l.at, l.level]), [["b", 10], ["c", 30]]);
  const bad = planMoves(fx, "c", ["Nope"]);
  assert.deepEqual(bad.unavailable, ["Nope"]);
});

test("tasks: presets and nearest owned", () => {
  assert.equal(presetTargets(fx.list, "stage:Ultimate").length, 2);
  assert.deepEqual(nearest(fx, new Set(["a"]), "c"), { from: "a", steps: 2 });
  assert.equal(nearest(fx, new Set(), "c"), null);
});

test("flowchart renders every node and highlights", () => {
  const svg = renderFlow(fx, { ids: idsAround(fx, "b"), highlight: new Set(["b>c"]), center: "b" });
  for (const nme of ["A", "B", "C", "D", "X"]) assert.ok(svg.includes(`>${nme}</text>`), `missing node ${nme}`);
  assert.ok(svg.includes('class="edge hl"'));
});

test("real seed data: Meramon -> Beelzemon: Blast Mode", () => {
  const g = buildGraph(JSON.parse(readFileSync(new URL("../data/digimon.json", import.meta.url), "utf8")));
  const r = planRoute(g, "meramon", "beelzemon-bm", { startAbi: 0 });
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.path.map((s) => s.to), ["skullmeramon", "beelzemon", "beelzemon-bm"]);
  assert.deepEqual([...g.parents.get("meramon")].sort(), ["agumon", "guilmon", "solarmon"]);
});

console.log(`\n${n} tests passed`);
