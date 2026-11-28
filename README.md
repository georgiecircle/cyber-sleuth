# Cyber Sleuth Companion

A fan-made static site for **Digimon Story: Cyber Sleuth - Complete Edition**. No build step; host it on GitHub Pages.

- **Digipedia**: searchable, filterable list with an "owned" tick and per-Digimon images.
- **Every path**: on each Digimon page, a flowchart of every ancestor and descendant.
- **Route planner (subtasks)**: pick a start and goal (e.g. Meramon -> Beelzemon: Blast Mode). Get the digivolve/de-digivolve order, where to farm ABI loops, and the stats to train. Save it as a subtask.
- **Tasks**: goal lists with presets (every Digimon, every Rookie/Champion/..., every Fire Digimon...) plus custom picks. Shows the closest Digimon you own for each missing one.
- **Move planner**: every skill a Digimon can have (own + inherited from earlier forms); tick a lineup and see which form to level to what.
- **Accounts** (optional): Firebase Auth + Firestore sync. See [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md).

## Run it

```
python3 -m http.server 8080     # then open http://localhost:8080
npm test                        # engine tests (Node 18+)
npm run validate                # sanity-check data/digimon.json
```

## IMPORTANT: the data is a starter set

`data/digimon.json` currently holds only the Meramon -> SkullMeramon -> Beelzemon -> Beelzemon: Blast Mode family
(13 Digimon). Only Meramon's requirements (Lv 14, ATK 40) and the Meramon/SkullMeramon move lists were checked against a source.
Entries marked `"verified": false` show an "unverified" badge on the site. The full roster (~340) is for you to fill in.
The best source is the game itself: DigiLab -> a Digimon's evolution screen shows each form's required level, stats, ABI and CAM.

### Data format (`data/digimon.json`)

```json
{
  "id": "lilithmon", "name": "Lilithmon", "stage": "Mega", "attribute": "Dark", "type": "Virus",
  "evolvesFrom": ["ladydevimon"],
  "req": { "level": 60, "int": 300, "abi": 60, "cam": 0, "items": ["Some Item"], "notes": "free text" },
  "moves": [{ "name": "Skill", "level": 1, "attribute": "Dark", "kind": "Magic", "source": "native" }],
  "verified": true
}
```

- `req` belongs to the Digimon being evolved INTO (its digivolution conditions). Stats: `level hp sp atk def int spd abi cam`.
  Training gates like "Ladydevimon needs INT trained for Lilithmon" are just a `req.int`: the planner lists every stat to reach along a route.
- `evolvesFrom` lists the forms that can digivolve into this one. De-digivolving goes the other way along the same links.
- `stage` is one of: Baby I, Baby II, Rookie, Champion, Armor, Ultimate, Mega, Ultra.
- `moves.source`: `native` (its own) or `inherited`. `level` is where this Digimon learns it.

### Bulk entry from a spreadsheet

Fill a spreadsheet, export CSV, then:

```
node tools/csv-to-json.mjs data/digimon.csv
node tools/validate.mjs
```

Column format is documented at the top of `tools/csv-to-json.mjs`.

### Images

Put an image at `img/<id>.png` (same `id` as in the JSON). Missing images fall back to `img/placeholder.svg`.
Only add images you have the right to use.

## Game rules the planner assumes (edit `js/rules.js`)

- ABI is capped at 200 and sets how many DigiFarm training points a Digimon can hold (50 + ABI/2).
- De-digivolving from a Rookie gives about 2 + level/5 ABI, from a Champion 3 + level/5 (community-reported). Higher stages are **extrapolated** at +1 per stage.
- ABI gained from digivolving is set to 0 (formula unknown), so the planner may suggest slightly more loops than strictly needed.
- Skills learned on an earlier form are assumed to carry over when digivolving.

If you find the real numbers, change them in `js/rules.js`; nothing else needs editing.

## Layout

```
index.html        css/style.css     img/
data/digimon.json
js/engine.js      pure logic: graph, route + ABI planner, move planner, tasks (unit-tested)
js/flowchart.js   SVG flowchart renderer
js/app.js         pages and routing
js/store.js       saved progress (localStorage + cloud merge)
js/auth.js        Firebase Auth/Firestore (CDN, only loads if configured)
js/firebase-config.js   <- paste your Firebase config here
js/rules.js       game-rule assumptions
tools/            validate + CSV import        tests/   engine tests
```
