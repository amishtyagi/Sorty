export const FOLDER_COLORS = ["sunflower", "sky", "bubblegum", "lilac", "peach", "aqua"];

export const DEFAULT_SETTINGS = {
  agreed: false,
  autoRemoveBought: false,
  checkHours: 12,
  notifyDrops: true,
  resetOnMove: false,
  smartNames: true,
  openInNewTab: true,
  theme: "system",
  sort: "manual",
  hideBought: false,
  unwatched: [],
  arrange: "mine",
  custom: null,
  earlier: null
};

const LOCK = "sorty-data";

export function newId() {
  return crypto.randomUUID();
}

export async function readAll() {
  const saved = await chrome.storage.local.get(["folders", "items", "settings"]);
  return {
    folders: saved.folders || {},
    items: saved.items || {},
    settings: { ...DEFAULT_SETTINGS, ...saved.settings }
  };
}

function changedRecords(before, after) {
  const changed = {};
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[id]) !== JSON.stringify(after[id])) changed[id] = before[id] ?? null;
  }
  return changed;
}

export function mutate(change) {
  return navigator.locks.request(LOCK, async () => {
    const db = await readAll();
    const before = structuredClone(db);
    const result = await change(db);
    const undo = { folders: changedRecords(before.folders, db.folders), items: changedRecords(before.items, db.items) };
    if (JSON.stringify(before.settings.earlier) !== JSON.stringify(db.settings.earlier)) undo.settings = { earlier: before.settings.earlier, arrange: before.settings.arrange };
    await chrome.storage.local.set({ folders: db.folders, items: db.items, settings: db.settings });
    return { result, undo };
  });
}

export function restore(undo) {
  return mutate((db) => {
    for (const kind of ["folders", "items"]) {
      for (const [id, record] of Object.entries(undo[kind])) {
        if (record) db[kind][id] = record;
        else delete db[kind][id];
      }
    }
    Object.assign(db.settings, undo.settings);
  });
}

export function updateSettings(patch) {
  return mutate((db) => Object.assign(db.settings, patch));
}

export async function readThumbs(ids) {
  const saved = await chrome.storage.local.get(ids.map((id) => `thumb:${id}`));
  return Object.fromEntries(Object.entries(saved).map(([key, value]) => [key.slice(6), value]));
}

export async function writeThumb(id, dataUrl) {
  await chrome.storage.local.set({ [`thumb:${id}`]: dataUrl });
}

export async function sweepThumbs() {
  const [{ items }, everything] = await Promise.all([readAll(), chrome.storage.local.get(null)]);
  const orphans = Object.keys(everything).filter((key) => key.startsWith("thumb:") && !items[key.slice(6)]);
  if (orphans.length) await chrome.storage.local.remove(orphans);
}
