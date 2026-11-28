// Turn a spreadsheet export into data/digimon.json.
//   node tools/csv-to-json.mjs data/digimon.csv
//
// Columns (header row required, any order):
//   id,name,stage,attribute,type,evolves_from,level,hp,sp,atk,def,int,spd,abi,cam,items,notes,moves,verified
// evolves_from : ids separated by ;            e.g.  agumon;guilmon
// items        : separated by ;                e.g.  Toy Gun
// moves        : name@level@source@attribute@kind separated by ;
//                e.g.  Burning Fist@1@native@Fire@Physical;Burst Flame II@25@inherited@Fire@Magic
// verified     : yes / no
import { readFileSync, writeFileSync } from "node:fs";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/csv-to-json.mjs file.csv"); process.exit(1); }

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const [head, ...body] = parseCsv(readFileSync(src, "utf8"));
const col = head.map((h) => h.trim().toLowerCase());
const out = body.map((r) => {
  const g = (k) => (r[col.indexOf(k)] ?? "").trim();
  const num = (k) => (g(k) === "" ? undefined : Number(g(k)));
  const req = {};
  for (const k of ["level", "hp", "sp", "atk", "def", "int", "spd", "abi", "cam"]) if (num(k) !== undefined) req[k] = num(k);
  if (g("items")) req.items = g("items").split(";").map((s) => s.trim()).filter(Boolean);
  if (g("notes")) req.notes = g("notes");
  const moves = g("moves").split(";").map((s) => s.trim()).filter(Boolean).map((m) => {
    const [name, level, source = "native", attribute, kind] = m.split("@");
    return { name, level: Number(level) || 1, attribute, kind, source };
  });
  return {
    id: g("id"), name: g("name"), stage: g("stage"), attribute: g("attribute"), type: g("type"),
    evolvesFrom: g("evolves_from").split(";").map((s) => s.trim()).filter(Boolean),
    req, moves, verified: /^(y|yes|true|1)$/i.test(g("verified")),
  };
});

writeFileSync(new URL("../data/digimon.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${out.length} Digimon to data/digimon.json - now run: node tools/validate.mjs`);
