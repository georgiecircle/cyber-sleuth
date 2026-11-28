// Layered SVG flowchart: one column per stage, edges flow left -> right.
import { reach, rankOf } from "./engine.js";

const W = 128, H = 34, GX = 56, GY = 12, PAD = 16, HEAD = 22;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Every Digimon you can reach from `id` going forward, backward, or both. */
export function idsAround(g, id, mode = "both") {
  const ids = new Set([id]);
  if (mode !== "down") reach(g, id, "up").forEach((x) => ids.add(x));
  if (mode !== "up") reach(g, id, "down").forEach((x) => ids.add(x));
  return ids;
}

/**
 * ids: Set of Digimon to draw. highlight: Set of "parent>child" edge keys to emphasise.
 * center: id to outline. Returns an SVG string.
 */
export function renderFlow(g, { ids, highlight = new Set(), center = null }) {
  const cols = new Map();
  for (const id of ids) {
    const d = g.byId.get(id);
    const r = rankOf(d.stage);
    if (!cols.has(r)) cols.set(r, []);
    cols.get(r).push(d);
  }
  const ranks = [...cols.keys()].sort((a, b) => a - b);
  const pos = new Map();
  let height = 0;
  ranks.forEach((r, ci) => {
    const col = cols.get(r).sort((a, b) => a.name.localeCompare(b.name));
    col.forEach((d, ri) => pos.set(d.id, { x: PAD + ci * (W + GX), y: PAD + HEAD + ri * (H + GY), d }));
    height = Math.max(height, PAD + HEAD + col.length * (H + GY));
  });
  const width = PAD * 2 + ranks.length * (W + GX) - GX;

  const edges = [];
  for (const id of ids) {
    for (const c of g.children.get(id) || []) {
      if (!ids.has(c)) continue;
      const a = pos.get(id), b = pos.get(c);
      const hl = highlight.has(`${id}>${c}`);
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
      const mx = (x1 + x2) / 2;
      const path = x2 > x1 ? `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` : `M${a.x + W / 2},${a.y + H} C${a.x + W / 2},${a.y + H + 30} ${b.x + W / 2},${b.y - 30} ${b.x + W / 2},${b.y}`;
      edges.push(`<path class="edge${hl ? " hl" : ""}" d="${path}" marker-end="url(#arr${hl ? "h" : ""})"/>`);
    }
  }
  // Draw highlighted edges last so they sit on top.
  edges.sort((x, y) => (x.includes("hl") ? 1 : 0) - (y.includes("hl") ? 1 : 0));

  const heads = ranks.map((r, ci) => {
    const stage = cols.get(r)[0].stage;
    return `<text class="colhead" x="${PAD + ci * (W + GX) + W / 2}" y="${PAD + 8}" text-anchor="middle">${esc(stage)}</text>`;
  });

  const nodes = [...pos.values()].map(({ x, y, d }) => {
    const cls = `node t-${String(d.type).toLowerCase()}${d.id === center ? " center" : ""}`;
    const label = d.name.length > 17 ? d.name.slice(0, 16) + "…" : d.name;
    return `<a href="#/d/${esc(d.id)}"><g class="${cls}"><title>${esc(d.name)} (${esc(d.stage)}, ${esc(d.attribute)}, ${esc(d.type)})</title>` +
      `<rect x="${x}" y="${y}" width="${W}" height="${H}" rx="8"/><text x="${x + W / 2}" y="${y + H / 2 + 4}" text-anchor="middle">${esc(label)}</text></g></a>`;
  });

  return `<svg class="flow" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Evolution flowchart">` +
    `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrow"/></marker>` +
    `<marker id="arrh" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrow hl"/></marker></defs>` +
    heads.join("") + edges.join("") + nodes.join("") + `</svg>`;
}
