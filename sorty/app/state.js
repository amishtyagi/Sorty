import { applyTheme } from "../shared/dom.js";
import { readAll, readThumbs } from "../lib/store.js";
import { hasAccess } from "../lib/tracker.js";
import { changeOf } from "../lib/price.js";

export const state = {
  db: { folders: {}, items: {}, settings: {} },
  thumbs: {},
  open: {},
  query: "",
  busy: new Set(),
  naming: new Set(),
  born: null,
  progress: null,
  drag: null
};

let paint = () => {};
let queued = null;

export function onPaint(handler) {
  paint = handler;
}

let pressed = false;
let waiting = false;

export function repaint() {
  waiting = pressed || Boolean(state.drag);
  if (!waiting) paint();
}

export function holdWhilePressed() {
  const release = () => setTimeout(() => {
    pressed = false;
    if (waiting) repaint();
  }, 60);
  document.addEventListener("pointerdown", () => { pressed = true; }, true);
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
}

async function load() {
  state.db = await readAll();
  const items = Object.values(state.db.items);
  const missing = items.map((item) => item.id).filter((id) => !state.thumbs[id]);
  if (missing.length) Object.assign(state.thumbs, await readThumbs(missing));
  await loadAccess(items);
  applyTheme(state.db.settings.theme);
}

export async function loadAccess(items = Object.values(state.db.items)) {
  const sites = new Map(items.map((item) => [new URL(item.url).hostname, item.url]));
  const entries = await Promise.all([...sites].map(async ([host, url]) => [host, await hasAccess(url)]));
  state.open = Object.fromEntries(entries);
}

export function refresh() {
  queued ||= Promise.resolve().then(async () => {
    queued = null;
    await load();
    repaint();
  });
  return queued;
}

export function canRead(item) {
  return Boolean(state.open[new URL(item.url).hostname]);
}

export function foldersInOrder() {
  return Object.values(state.db.folders).sort((a, b) => a.order - b.order);
}

export function itemsOf(folderId) {
  return Object.values(state.db.items).filter((item) => (item.folderId || null) === folderId).sort((a, b) => a.order - b.order);
}

function matches(item, query) {
  const folder = state.db.folders[item.folderId]?.name || "";
  const text = `${item.title} ${item.siteName} ${item.brand || ""} ${item.note || ""} ${folder}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

const byPrice = (item) => item.price || Infinity;
const dropOf = (item) => {
  const change = changeOf(item);
  return change.direction === "down" ? change.percent : change.direction === "up" ? -change.percent : 0;
};

const SORTS = {
  manual: (a, b) => a.order - b.order,
  newest: (a, b) => b.addedAt - a.addedAt,
  low: (a, b) => byPrice(a) - byPrice(b),
  high: (a, b) => (b.price || 0) - (a.price || 0),
  drop: (a, b) => dropOf(b) - dropOf(a),
  name: (a, b) => a.title.localeCompare(b.title)
};

export function arranged(items) {
  const { sort, hideBought } = state.db.settings;
  return items
    .filter((item) => !(hideBought && item.bought) && (!state.query || matches(item, state.query)))
    .sort(SORTS[sort] || SORTS.manual);
}
