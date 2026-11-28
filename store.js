// Saved progress. Always kept in localStorage; mirrored to Firestore when signed in.
const KEY = "dcs-companion-v1";
const fresh = () => ({ owned: [], tasks: [], subtasks: [], lineups: [] });

function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return fresh(); }
}

let state = load();
let cloud = null;
let timer = null;
let syncStatus = "local";
const subs = new Set();

const emit = () => subs.forEach((f) => f());

function persist(push = true) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  if (push && cloud) {
    syncStatus = "saving";
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { await cloud.save(state); syncStatus = "synced"; }
      catch (e) { console.error(e); syncStatus = "error"; }
      emit();
    }, 800);
  }
}

const mergeById = (a = [], b = []) => {
  const m = new Map(a.map((x) => [x.id, x]));
  for (const x of b) m.set(x.id, x); // second argument wins on conflict
  return [...m.values()];
};

export const store = {
  get: () => state,
  status: () => syncStatus,
  uid: () => Math.random().toString(36).slice(2, 9),
  update(fn) { fn(state); persist(); emit(); },
  /** Merge what's in the cloud with what's on this device (nothing is lost). */
  mergeIn(remote) {
    const r = { ...fresh(), ...remote };
    state = {
      owned: [...new Set([...state.owned, ...r.owned])],
      tasks: mergeById(state.tasks, r.tasks),
      subtasks: mergeById(state.subtasks, r.subtasks),
      lineups: mergeById(state.lineups, r.lineups),
    };
    persist(false);
    emit();
  },
  setCloud(c) { cloud = c; syncStatus = c ? "synced" : "local"; emit(); },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
};
