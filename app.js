import { RULES, STAT_KEYS, STAT_LABEL } from "./rules.js";
import { buildGraph, planRoute, planMoves, movesFor, nearest, presetTargets } from "./engine.js";
import { renderFlow, idsAround } from "./flowchart.js";
import { store } from "./store.js";
import * as auth from "./auth.js";

const app = document.querySelector("#app");
let G;

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nameOf = (id) => G.byId.get(id)?.name ?? id;
const idByName = (n) => { n = String(n).trim().toLowerCase(); return G.list.find((d) => d.name.toLowerCase() === n || d.id === n)?.id; };
const link = (id) => `<a href="#/d/${esc(id)}">${esc(nameOf(id))}</a>`;
const pic = (id) => `<img class="pic" loading="lazy" alt="" src="img/${esc(id)}.png" onerror="this.onerror=null;this.src='img/placeholder.svg'">`;
const owned = () => new Set(store.get().owned);
const picker = (id, ph, val = "") => `<input id="${id}" list="dl" placeholder="${esc(ph)}" value="${esc(val ? nameOf(val) : "")}" autocomplete="off">`;

function reqText(req = {}) {
  const parts = STAT_KEYS.filter((k) => req[k] != null).map((k) => `${STAT_LABEL[k]} ${req[k]}`);
  if (req.items?.length) parts.push("Item: " + req.items.join(", "));
  if (req.notes) parts.push(req.notes);
  return parts.length ? parts.join(" · ") : "<span class='muted'>not entered yet</span>";
}

function toggleOwned(id, on) {
  store.update((s) => {
    const set = new Set(s.owned);
    on ? set.add(id) : set.delete(id);
    s.owned = [...set];
  });
}

/* ---------- Digipedia ---------- */
const filt = { q: "", stage: "", attr: "", type: "", own: "" };

function gridHtml() {
  const o = owned();
  const q = filt.q.toLowerCase();
  const rows = G.list.filter((d) =>
    (!q || d.name.toLowerCase().includes(q)) &&
    (!filt.stage || d.stage === filt.stage) &&
    (!filt.attr || d.attribute === filt.attr) &&
    (!filt.type || d.type === filt.type) &&
    (!filt.own || (filt.own === "yes") === o.has(d.id)));
  if (!rows.length) return `<p class="muted">No Digimon match.</p>`;
  return rows.map((d) => `
    <article class="card">
      <a href="#/d/${esc(d.id)}">${pic(d.id)}<h3>${esc(d.name)}</h3></a>
      <p class="muted">${esc(d.stage)} · ${esc(d.attribute)} · ${esc(d.type)}</p>
      <label class="own"><input type="checkbox" data-own="${esc(d.id)}" ${o.has(d.id) ? "checked" : ""}> Owned</label>
    </article>`).join("");
}

function viewDigipedia() {
  const uniq = (k) => [...new Set(G.list.map((d) => d[k]))].sort();
  const sel = (id, label, vals, cur) => `<select id="${id}"><option value="">${label}</option>${vals.map((v) => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
  const stages = Object.keys(RULES.stageRank).filter((s) => G.list.some((d) => d.stage === s));
  const entered = G.list.filter((d) => Object.keys(d.req || {}).length).length;
  return {
    html: `<h1>Digipedia</h1>
      <p class="muted">${G.list.length} Digimon in the data · ${owned().size} owned · ${entered} have digivolution requirements entered.</p>
      <div class="filters">
        <input id="q" type="search" placeholder="Search name…" value="${esc(filt.q)}">
        ${sel("fs", "Any stage", stages, filt.stage)}${sel("fa", "Any attribute", uniq("attribute"), filt.attr)}${sel("ft", "Any type", uniq("type"), filt.type)}
        <select id="fo"><option value="">Owned + not</option><option value="yes" ${filt.own === "yes" ? "selected" : ""}>Owned</option><option value="no" ${filt.own === "no" ? "selected" : ""}>Not owned</option></select>
      </div>
      <div id="grid" class="grid">${gridHtml()}</div>`,
    bind() {
      const redraw = () => { document.querySelector("#grid").innerHTML = gridHtml(); };
      document.querySelector("#q").oninput = (e) => { filt.q = e.target.value; redraw(); };
      for (const [id, k] of [["fs", "stage"], ["fa", "attr"], ["ft", "type"], ["fo", "own"]]) document.querySelector("#" + id).onchange = (e) => { filt[k] = e.target.value; redraw(); };
      document.querySelector("#grid").onchange = (e) => { if (e.target.dataset.own) toggleOwned(e.target.dataset.own, e.target.checked); };
    },
  };
}

/* ---------- Detail ---------- */
let flowMode = "both";

function viewDetail(id) {
  const d = G.byId.get(id);
  if (!d) return { html: `<h1>Not found</h1><p><a href="#/digipedia">Back to the Digipedia</a></p>` };
  const o = owned();
  const from = G.parents.get(id), to = G.children.get(id);
  const moves = (d.moves || []).map((m) => `<tr><td>${esc(m.name)}</td><td>${m.level ?? ""}</td><td>${esc(m.attribute ?? "")}</td><td>${esc(m.kind ?? "")}</td><td>${esc(m.source ?? "")}</td></tr>`).join("");
  const modeBtn = (m, l) => `<button data-mode="${m}" class="${flowMode === m ? "on" : ""}">${l}</button>`;
  return {
    html: `<p><a href="#/digipedia">← Digipedia</a></p>
      <div class="detail">
        ${pic(id)}
        <div>
          <h1>${esc(d.name)}</h1>
          <p>${esc(d.stage)} · ${esc(d.attribute)} · ${esc(d.type)} ${d.verified ? "" : "<span class='badge'>data unverified</span>"}</p>
          <label class="own"><input type="checkbox" id="own" ${o.has(id) ? "checked" : ""}> I own this Digimon</label>
          <p><strong>Digivolution requirements:</strong> ${reqText(d.req)}</p>
          <p><strong>Evolves from:</strong> ${from.length ? from.map(link).join(", ") : "<span class='muted'>—</span>"}</p>
          <p><strong>Evolves into:</strong> ${to.length ? to.map(link).join(", ") : "<span class='muted'>—</span>"}</p>
          <p><a class="btn" href="#/planner/q:${esc(id)}:">Plan a route from here</a> <a class="btn" href="#/planner/q::${esc(id)}">Plan a route to here</a> <a class="btn" href="#/moves/${esc(id)}">Move planner</a></p>
        </div>
      </div>
      <h2>Every path</h2>
      <div class="seg">${modeBtn("up", "Backward")}${modeBtn("both", "Both")}${modeBtn("down", "Forward")}</div>
      <div class="flow-wrap">${renderFlow(G, { ids: idsAround(G, id, flowMode), center: id })}</div>
      <h2>Moves</h2>
      ${moves ? `<table><thead><tr><th>Name</th><th>Lv</th><th>Attr</th><th>Kind</th><th>Source</th></tr></thead><tbody>${moves}</tbody></table>` : "<p class='muted'>No moves entered yet.</p>"}`,
    bind() {
      document.querySelector("#own")?.addEventListener("change", (e) => toggleOwned(id, e.target.checked));
      document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { flowMode = b.dataset.mode; render(); }));
    },
  };
}

/* ---------- Planner (subtasks) ---------- */
const plan = { start: "", goal: "", abi: 0, level: 50, name: "" };

function stepHtml(s) {
  if (s.type === "digivolve") return `<li><b>Digivolve</b> ${link(s.from)} → ${link(s.to)}<br><span class="muted">needs ${reqText(s.req)} · ABI at this point ≈ ${s.abi}</span></li>`;
  if (s.type === "devolve") return `<li><b>De-digivolve</b> ${link(s.from)} → ${link(s.to)} <span class="muted">(≈ +${s.abiGain} ABI)</span></li>`;
  return `<li class="farm"><b>Farm ABI</b> at ${link(s.at)}: loop ${link(s.lo)} ⇄ ${link(s.hi)} <b>×${s.loops}</b>
    <br><span class="muted">level to ≥ ${s.level} before each digivolve · ≈ +${s.gainPerLoop} ABI per loop → ABI ≈ ${s.abiAfter}</span></li>`;
}

function resultHtml() {
  if (!plan.start || !plan.goal) return `<p class="muted">Pick a start and a goal.</p>`;
  const r = planRoute(G, plan.start, plan.goal, { startAbi: plan.abi, loopLevel: plan.level });
  if (!r.ok) return `<p class="warn">${esc(r.reason)}</p>`;
  const hl = new Set(r.steps.flatMap((s) => (s.type === "digivolve" ? [`${s.from}>${s.to}`] : s.type === "devolve" ? [`${s.to}>${s.from}`] : [`${s.lo}>${s.hi}`])));
  const needs = Object.entries(r.statNeeds).map(([k, v]) => `${STAT_LABEL[k]} ≥ ${v}`).join(", ") || "none entered";
  return `
    <div class="summary">
      <div><span class="muted">Highest ABI needed</span><b>${r.abiNeeded}</b></div>
      <div><span class="muted">ABI at the end</span><b>${r.abiEnd}</b></div>
      <div><span class="muted">Training points available</span><b>${r.trainBudget}</b></div>
    </div>
    <p><strong>Stats to reach along the way:</strong> ${esc(needs)}. Train these on the DigiFarm (extra points are capped by your ABI) and keep them in mind when picking which Digimon to level.</p>
    <ol class="steps">${r.steps.map(stepHtml).join("") || "<li>You're already there.</li>"}</ol>
    <div class="flow-wrap">${renderFlow(G, { ids: r.nodes, highlight: hl, center: plan.goal })}</div>`;
}

function viewPlanner(arg) {
  if (arg?.startsWith("q:")) { const [, a, b] = arg.split(":"); plan.start = a || plan.start; plan.goal = b || plan.goal; location.replace("#/planner"); }
  else if (arg) {
    const t = store.get().subtasks.find((x) => x.id === arg);
    if (t) Object.assign(plan, { start: t.start, goal: t.goal, abi: t.abi, level: t.level, name: t.name });
  }
  const saved = store.get().subtasks;
  return {
    html: `<h1>Route planner</h1>
      <p class="muted">Pick where you are and what you want. You get the digivolve/de-digivolve order, when to farm ABI, and the stats to train.</p>
      <div class="form">
        <label>Start ${picker("ps", "e.g. Meramon", plan.start)}</label>
        <label>Goal ${picker("pg", "e.g. Beelzemon: Blast Mode", plan.goal)}</label>
        <label>Current ABI <input id="pa" type="number" min="0" max="${RULES.abiCap}" value="${plan.abi}"></label>
        <label>Level you'll farm at <input id="pl" type="number" min="1" max="99" value="${plan.level}"></label>
      </div>
      <div id="result">${resultHtml()}</div>
      <div class="form"><label>Save as subtask <input id="pn" placeholder="e.g. Meramon → Beelzemon BM" value="${esc(plan.name)}"></label><button id="save">Save subtask</button></div>
      <h2>Saved subtasks</h2>
      ${saved.length ? `<ul class="list">${saved.map((t) => `<li><a href="#/planner/${t.id}">${esc(t.name)}</a> <span class="muted">${esc(nameOf(t.start))} → ${esc(nameOf(t.goal))}</span> <button data-del="${t.id}" class="link">delete</button></li>`).join("")}</ul>` : "<p class='muted'>Nothing saved yet.</p>"}`,
    bind() {
      const recompute = () => { document.querySelector("#result").innerHTML = resultHtml(); };
      const read = () => {
        plan.start = idByName(document.querySelector("#ps").value) || "";
        plan.goal = idByName(document.querySelector("#pg").value) || "";
        plan.abi = Number(document.querySelector("#pa").value) || 0;
        plan.level = Number(document.querySelector("#pl").value) || 50;
        recompute();
      };
      ["#ps", "#pg", "#pa", "#pl"].forEach((s) => document.querySelector(s).addEventListener("input", read));
      document.querySelector("#pn").oninput = (e) => { plan.name = e.target.value; };
      document.querySelector("#save").onclick = () => {
        if (!plan.start || !plan.goal) return alert("Pick a start and a goal first.");
        store.update((s) => s.subtasks.push({ id: store.uid(), name: plan.name || `${nameOf(plan.start)} → ${nameOf(plan.goal)}`, start: plan.start, goal: plan.goal, abi: plan.abi, level: plan.level }));
        render();
      };
      document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => { store.update((s) => { s.subtasks = s.subtasks.filter((t) => t.id !== b.dataset.del); }); render(); }));
    },
  };
}

/* ---------- Tasks ---------- */
function viewTasks() {
  const o = owned();
  const stages = Object.keys(RULES.stageRank).filter((s) => G.list.some((d) => d.stage === s));
  const attrs = [...new Set(G.list.map((d) => d.attribute))].sort();
  const taskHtml = (t) => {
    const done = t.targets.filter((id) => o.has(id));
    const left = t.targets.filter((id) => !o.has(id));
    const pct = t.targets.length ? Math.round((done.length / t.targets.length) * 100) : 0;
    const hints = left.slice(0, 40).map((id) => {
      const n = nearest(G, o, id);
      const how = n && n.steps ? `<a href="#/planner/q:${esc(n.from)}:${esc(id)}">${n.steps} step${n.steps > 1 ? "s" : ""} from ${esc(nameOf(n.from))}</a>` : n ? "" : "<span class='muted'>no route in data yet</span>";
      return `<li><label><input type="checkbox" data-own="${esc(id)}"> ${link(id)}</label> ${how}</li>`;
    }).join("");
    return `<section class="task"><h3>${esc(t.name)} <span class="muted">${done.length}/${t.targets.length}</span> <button class="link" data-deltask="${t.id}">delete</button></h3>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${left.length ? `<details><summary>${left.length} to go</summary><ul class="list">${hints}</ul>${left.length > 40 ? `<p class="muted">Showing the first 40.</p>` : ""}</details>` : "<p>✓ Complete</p>"}</section>`;
  };
  const tasks = store.get().tasks;
  return {
    html: `<h1>Tasks</h1>
      <p class="muted">A task is a goal list. Ticking a Digimon marks it owned everywhere on the site.</p>
      <div class="form">
        <label>Name <input id="tn" placeholder="e.g. Fill out the Digipedia"></label>
        <label>Preset <select id="tp"><option value="">Custom only</option><option value="all">Fill out the Digipedia (every Digimon)</option>
          ${stages.map((s) => `<option value="stage:${esc(s)}">Every ${esc(s)}</option>`).join("")}
          ${attrs.map((a) => `<option value="attr:${esc(a)}">Every ${esc(a)} Digimon</option>`).join("")}</select></label>
        <label>Plus these (comma-separated) <input id="tc" list="dl" placeholder="Beelzemon, Gankoomon"></label>
        <button id="mk">Create task</button>
      </div>
      ${tasks.length ? tasks.map(taskHtml).join("") : "<p class='muted'>No tasks yet.</p>"}`,
    bind() {
      document.querySelector("#mk").onclick = () => {
        const preset = document.querySelector("#tp").value;
        const extra = document.querySelector("#tc").value.split(",").map(idByName).filter(Boolean);
        const targets = [...new Set([...(preset ? presetTargets(G.list, preset) : []), ...extra])];
        if (!targets.length) return alert("Choose a preset or name at least one Digimon (names must match the Digipedia).");
        const label = document.querySelector("#tp").selectedOptions[0].textContent;
        store.update((s) => s.tasks.push({ id: store.uid(), name: document.querySelector("#tn").value || (preset ? label : "Custom task"), targets }));
        render();
      };
      app.onchange = (e) => { if (e.target.dataset?.own) { toggleOwned(e.target.dataset.own, e.target.checked); render(); } };
      document.querySelectorAll("[data-deltask]").forEach((b) => (b.onclick = () => { store.update((s) => { s.tasks = s.tasks.filter((t) => t.id !== b.dataset.deltask); }); render(); }));
    },
  };
}

/* ---------- Move planner ---------- */
const mv = { target: "", picked: new Set(), name: "" };

function movePlanHtml() {
  if (!mv.target || !mv.picked.size) return `<p class="muted">Tick the skills you want.</p>`;
  const r = planMoves(G, mv.target, [...mv.picked]);
  if (!r.ok) return `<p class="warn">${esc(r.reason || "Couldn't plan that lineup.")}</p>`;
  const miss = r.unavailable.length ? `<p class="warn">Not available to ${esc(nameOf(mv.target))}: ${esc(r.unavailable.join(", "))}</p>` : "";
  const lines = r.levelUps.map((l) => `<li>As ${link(l.at)}${l.learns.length ? `: reach <b>Lv ${l.level}</b> to learn ${esc(l.learns.join(", "))}` : ""}${l.at === mv.target ? "" : ", then digivolve"}</li>`).join("");
  return `${miss}<p><strong>Route:</strong> ${r.route.map(link).join(" → ")}</p><ol class="steps">${lines}</ol>
    <p class="muted">Assumes skills learned on an earlier form are kept after digivolving.</p>`;
}

function viewMoves(arg) {
  if (arg && G.byId.has(arg) && mv.target !== arg) { mv.target = arg; mv.picked = new Set(); }
  const lineups = store.get().lineups;
  const table = () => {
    if (!mv.target) return "<p class='muted'>Choose a Digimon to see every skill it can have.</p>";
    const all = movesFor(G, mv.target);
    if (!all.size) return "<p class='muted'>No moves entered for this Digimon or its earlier forms yet.</p>";
    return `<table><thead><tr><th></th><th>Skill</th><th>Attr</th><th>Kind</th><th>Learn at</th></tr></thead><tbody>` +
      [...all.entries()].map(([name, c]) => `<tr><td><input type="checkbox" data-mv="${esc(name)}" ${mv.picked.has(name) ? "checked" : ""}></td><td>${esc(name)}</td><td>${esc(c[0].attribute ?? "")}</td><td>${esc(c[0].kind ?? "")}</td>
        <td>${c.map((x) => `${esc(nameOf(x.owner))} Lv ${x.level ?? "?"} <span class="muted">(${esc(x.source ?? "")})</span>`).join("<br>")}</td></tr>`).join("") + `</tbody></table>`;
  };
  return {
    html: `<h1>Move planner</h1>
      <div class="form"><label>Digimon ${picker("mt", "e.g. SkullMeramon", mv.target)}</label></div>
      <div id="mvtable">${table()}</div>
      <h2>Your lineup</h2><div id="mvplan">${movePlanHtml()}</div>
      <div class="form"><label>Lineup name <input id="mn" value="${esc(mv.name)}"></label><button id="msave">Save lineup</button></div>
      <h2>Saved lineups</h2>
      ${lineups.length ? `<ul class="list">${lineups.map((l) => `<li><a href="#" data-load="${l.id}">${esc(l.name)}</a> <span class="muted">${esc(nameOf(l.target))}: ${esc(l.moves.join(", "))}</span> <button class="link" data-dell="${l.id}">delete</button></li>`).join("")}</ul>` : "<p class='muted'>Nothing saved yet.</p>"}`,
    bind() {
      document.querySelector("#mt").oninput = (e) => {
        const id = idByName(e.target.value);
        if (id && id !== mv.target) { mv.target = id; mv.picked = new Set(); document.querySelector("#mvtable").innerHTML = table(); document.querySelector("#mvplan").innerHTML = movePlanHtml(); }
      };
      document.querySelector("#mvtable").onchange = (e) => {
        const n = e.target.dataset.mv; if (!n) return;
        e.target.checked ? mv.picked.add(n) : mv.picked.delete(n);
        document.querySelector("#mvplan").innerHTML = movePlanHtml();
      };
      document.querySelector("#mn").oninput = (e) => { mv.name = e.target.value; };
      document.querySelector("#msave").onclick = () => {
        if (!mv.target || !mv.picked.size) return alert("Pick a Digimon and at least one skill.");
        store.update((s) => s.lineups.push({ id: store.uid(), name: mv.name || `${nameOf(mv.target)} lineup`, target: mv.target, moves: [...mv.picked] }));
        render();
      };
      document.querySelectorAll("[data-load]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); const l = store.get().lineups.find((x) => x.id === a.dataset.load); mv.target = l.target; mv.picked = new Set(l.moves); mv.name = l.name; render(); }));
      document.querySelectorAll("[data-dell]").forEach((b) => (b.onclick = () => { store.update((s) => { s.lineups = s.lineups.filter((l) => l.id !== b.dataset.dell); }); render(); }));
    },
  };
}

/* ---------- Account ---------- */
let authMsg = "";

function viewAccount() {
  const u = auth.currentUser();
  const sync = { local: "Saved on this device only", saving: "Saving…", synced: "Synced to your account", error: "Sync error (still saved on this device)" }[store.status()];
  let body;
  if (!auth.configured) {
    body = `<p>Accounts aren't switched on yet. Follow <code>docs/FIREBASE_SETUP.md</code> and paste your config into <code>js/firebase-config.js</code>. Everything else works without it; progress just stays in this browser.</p>`;
  } else if (!auth.isReady()) {
    body = `<p class="muted">Loading…</p>`;
  } else if (u) {
    body = `<p>Signed in as <b>${esc(u.email || u.displayName || u.uid)}</b>.</p><p class="muted">${sync}</p><button id="out">Sign out</button>`;
  } else {
    body = `<div class="form"><label>Email <input id="em" type="email" autocomplete="email"></label><label>Password <input id="pw" type="password" autocomplete="current-password"></label></div>
      <p><button id="in">Sign in</button> <button id="up">Create account</button> <button id="gg">Continue with Google</button> <button id="rs" class="link">Forgot password?</button></p>`;
  }
  return {
    html: `<h1>Account</h1>${body}<p class="warn" id="amsg">${esc(authMsg)}</p>`,
    bind() {
      const go = (fn) => async () => {
        try { authMsg = ""; await fn(); } catch (e) { authMsg = e.code ? e.code.replace("auth/", "").replace(/-/g, " ") : e.message; render(); }
      };
      const val = (id) => document.querySelector(id).value.trim();
      document.querySelector("#in")?.addEventListener("click", go(() => auth.signIn(val("#em"), val("#pw"))));
      document.querySelector("#up")?.addEventListener("click", go(() => auth.signUp(val("#em"), val("#pw"))));
      document.querySelector("#gg")?.addEventListener("click", go(() => auth.signInGoogle()));
      document.querySelector("#rs")?.addEventListener("click", go(async () => { await auth.resetPassword(val("#em")); authMsg = "Password reset email sent."; render(); }));
      document.querySelector("#out")?.addEventListener("click", go(() => auth.signOutUser()));
    },
  };
}

/* ---------- router ---------- */
function render() {
  const [route = "digipedia", arg] = location.hash.replace(/^#\/?/, "").split("/");
  app.onchange = null;
  const views = { "": viewDigipedia, digipedia: viewDigipedia, d: () => viewDetail(arg), planner: () => viewPlanner(arg), tasks: viewTasks, moves: () => viewMoves(arg), account: viewAccount };
  const v = (views[route] || viewDigipedia)();
  app.innerHTML = v.html;
  v.bind?.();
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#/${route === "d" ? "digipedia" : route}`));
  const acct = document.querySelector("#acct");
  const u = auth.currentUser();
  acct.textContent = u ? "Account ✓" : "Sign in";
}

async function main() {
  const res = await fetch("data/digimon.json");
  G = buildGraph(await res.json());
  document.querySelector("#dl").innerHTML = G.list.map((d) => `<option value="${esc(d.name)}">`).join("");
  window.addEventListener("hashchange", render);
  auth.onAuthChange(render);
  store.subscribe(() => { if (location.hash.startsWith("#/account")) render(); });
  render();
  auth.initAuth();
}

main().catch((e) => { app.innerHTML = `<h1>Couldn't load the data</h1><p class="warn">${esc(e.message)}</p><p>If you opened index.html directly from a folder, serve it instead: <code>python3 -m http.server</code>.</p>`; });
