// Pure logic: no DOM, no network. Runs in the browser and in Node (see tests/).
import { RULES, STAT_KEYS } from "./rules.js";

export const rankOf = (stage) => RULES.stageRank[stage] ?? 0;

/* ---------- graph ---------- */

export function buildGraph(list) {
  const byId = new Map(list.map((d) => [d.id, d]));
  const parents = new Map();
  const children = new Map();
  for (const d of list) { parents.set(d.id, []); children.set(d.id, []); }
  for (const d of list) {
    for (const p of d.evolvesFrom || []) {
      if (!byId.has(p)) continue; // tools/validate.mjs reports these
      parents.get(d.id).push(p);
      children.get(p).push(d.id);
    }
  }
  return { list, byId, parents, children };
}

/** dir "up" = every ancestor (devolve targets), "down" = every descendant (digivolve targets). */
export function reach(g, id, dir) {
  const m = dir === "down" ? g.children : g.parents;
  const seen = new Set();
  const q = [id];
  while (q.length) {
    const x = q.shift();
    for (const y of m.get(x) || []) if (!seen.has(y)) { seen.add(y); q.push(y); }
  }
  return seen;
}

/** Shortest sequence of digivolve/devolve moves from start to goal. */
export function findPath(g, start, goal, { allowDevolve = true } = {}) {
  if (start === goal) return [];
  const prev = new Map([[start, null]]);
  const q = [start];
  while (q.length) {
    const x = q.shift();
    const next = [
      ...(g.children.get(x) || []).map((y) => [y, "digivolve"]),
      ...(allowDevolve ? (g.parents.get(x) || []).map((y) => [y, "devolve"]) : []),
    ];
    for (const [y, type] of next) {
      if (prev.has(y)) continue;
      prev.set(y, { from: x, type });
      if (y === goal) {
        const out = [];
        let cur = goal;
        while (prev.get(cur)) { const p = prev.get(cur); out.unshift({ from: p.from, to: cur, type: p.type }); cur = p.from; }
        return out;
      }
      q.push(y);
    }
  }
  return null;
}

/* ---------- ABI ---------- */

export const devolveGain = (stage, level) =>
  (RULES.devolveBase[stage] ?? 2) + Math.floor((level || 0) / 5);

const reqOf = (g, id) => g.byId.get(id)?.req || {};

function bestLoop(g, cur, abi, level, canDropBack) {
  let best = null;
  const consider = (lo, hi) => {
    const gain = devolveGain(g.byId.get(hi).stage, level) + RULES.digivolveAbi;
    if (!best || gain > best.gain) best = { lo, hi, gain };
  };
  // Loop up: evolve into a child, then devolve back (child must be evolvable at current ABI).
  for (const v of g.children.get(cur) || []) if ((reqOf(g, v).abi || 0) <= abi) consider(cur, v);
  // Loop down: devolve to a parent, then evolve back into the current form.
  if (canDropBack) for (const p of g.parents.get(cur) || []) consider(p, cur);
  return best;
}

/**
 * Plan a route from startId to goalId, inserting ABI-farming loops wherever the next
 * digivolution needs more ABI than we have, and collecting stat/training requirements.
 */
export function planRoute(g, startId, goalId, opts = {}) {
  const startAbi = Math.max(0, Number(opts.startAbi) || 0);
  const loopLevel = Number(opts.loopLevel) || 50;
  if (!g.byId.has(startId) || !g.byId.has(goalId)) return { ok: false, reason: "Pick a start and a goal Digimon." };

  const path = findPath(g, startId, goalId);
  if (!path) return { ok: false, reason: "No digivolve/devolve route connects these two (yet) in the current data." };

  const steps = [];
  const nodes = new Set([startId]);
  let abi = startAbi;
  let cur = startId;
  let abiNeeded = 0;
  const statNeeds = {};

  for (const mv of path) {
    if (mv.type === "digivolve") {
      const req = reqOf(g, mv.to);
      abiNeeded = Math.max(abiNeeded, req.abi || 0);
      if ((req.abi || 0) > abi) {
        const canDropBack = (reqOf(g, cur).abi || 0) <= abi;
        const loop = bestLoop(g, cur, abi, loopLevel, canDropBack);
        if (!loop) {
          return { ok: false, reason: `Stuck at ${g.byId.get(cur).name}: ${g.byId.get(mv.to).name} needs ${req.abi} ABI and there is no loop available to farm it from here.`, steps, path };
        }
        const loops = Math.ceil((req.abi - abi) / loop.gain);
        abi += loops * loop.gain;
        steps.push({ type: "farm", at: cur, lo: loop.lo, hi: loop.hi, loops, gainPerLoop: loop.gain, abiAfter: abi, level: loopLevel });
        nodes.add(loop.lo); nodes.add(loop.hi);
      }
      for (const k of STAT_KEYS) if (req[k] != null && k !== "abi") statNeeds[k] = Math.max(statNeeds[k] || 0, req[k]);
      steps.push({ type: "digivolve", from: cur, to: mv.to, req, abi });
      abi += RULES.digivolveAbi;
    } else {
      const gain = devolveGain(g.byId.get(cur).stage, loopLevel);
      steps.push({ type: "devolve", from: cur, to: mv.to, abiGain: gain });
      abi += gain;
    }
    cur = mv.to;
    nodes.add(cur);
  }
  abi = Math.min(abi, RULES.abiCap);
  return { ok: true, path, steps, nodes, abiNeeded, abiEnd: abi, statNeeds, trainBudget: RULES.trainBudget(abi), loopLevel };
}

/* ---------- moves ---------- */

/** name -> every place this skill can come from (the Digimon itself or any ancestor). */
export function movesFor(g, id) {
  const owners = [id, ...reach(g, id, "up")];
  const out = new Map();
  for (const o of owners) {
    for (const m of g.byId.get(o).moves || []) {
      if (!out.has(m.name)) out.set(m.name, []);
      out.get(m.name).push({ ...m, owner: o, direct: o === id });
    }
  }
  return out;
}

function routeThrough(g, owners, targetId) {
  const ordered = [...new Set(owners)].sort((a, b) => rankOf(g.byId.get(a).stage) - rankOf(g.byId.get(b).stage));
  if (ordered[ordered.length - 1] !== targetId) ordered.push(targetId);
  const route = [ordered[0]];
  let cost = 0;
  for (let i = 1; i < ordered.length; i++) {
    const p = findPath(g, ordered[i - 1], ordered[i], { allowDevolve: false });
    if (!p) return null;
    for (const s of p) route.push(s.to);
    cost += p.length;
  }
  return { route, cost };
}

/** Which Digimon to level where so the wanted skills all end up on the target. */
export function planMoves(g, targetId, wanted) {
  const avail = movesFor(g, targetId);
  const unavailable = wanted.filter((n) => !avail.has(n));
  const picks = wanted.filter((n) => avail.has(n));
  const choices = picks.map((n) =>
    [...avail.get(n)].sort((a, b) => (b.direct - a.direct) || rankOf(g.byId.get(b.owner).stage) - rankOf(g.byId.get(a.owner).stage)));

  let best = null;
  let tried = 0;
  const chosen = [];
  (function dfs(i) {
    if (tried > 5000) return;
    if (i === choices.length) {
      tried++;
      const r = routeThrough(g, chosen.map((c) => c.owner), targetId);
      if (r && (!best || r.cost < best.cost)) best = { ...r, chosen: [...chosen] };
      return;
    }
    for (const c of choices[i]) { chosen.push(c); dfs(i + 1); chosen.pop(); }
  })(0);

  if (!best) return { ok: picks.length === 0, unavailable, reason: picks.length ? "These skills can't all be learned along one digivolution line. Try removing one." : undefined, route: [], levelUps: [] };

  const levelUps = best.route.map((id) => {
    const here = best.chosen.filter((c) => c.owner === id);
    return { at: id, level: here.reduce((m, c) => Math.max(m, c.level || 1), 1), learns: here.map((c) => c.name) };
  });
  return { ok: true, unavailable, route: best.route, levelUps };
}

/* ---------- tasks ---------- */

export function presetTargets(list, key) {
  if (key === "all") return list.map((d) => d.id);
  if (key.startsWith("stage:")) return list.filter((d) => d.stage === key.slice(6)).map((d) => d.id);
  if (key.startsWith("attr:")) return list.filter((d) => d.attribute === key.slice(5)).map((d) => d.id);
  if (key.startsWith("type:")) return list.filter((d) => d.type === key.slice(5)).map((d) => d.id);
  return [];
}

/** Closest Digimon you already own to a target, by number of digivolve/devolve moves. */
export function nearest(g, ownedSet, targetId) {
  if (ownedSet.has(targetId)) return { from: targetId, steps: 0 };
  const seen = new Set([targetId]);
  let frontier = [targetId];
  let steps = 0;
  while (frontier.length) {
    steps++;
    const next = [];
    for (const x of frontier) {
      for (const y of [...(g.children.get(x) || []), ...(g.parents.get(x) || [])]) {
        if (seen.has(y)) continue;
        if (ownedSet.has(y)) return { from: y, steps };
        seen.add(y); next.push(y);
      }
    }
    frontier = next;
  }
  return null;
}
