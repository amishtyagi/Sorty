import { applyTheme } from "../shared/dom.js";
import { readAll, readThumbs } from "../lib/store.js";
import { hasAccess } from "../lib/tracker.js";
import { changeOf } from "../lib/price.js";
import { ORDERS } from "../lib/arrange.js";
import { childrenOf, treeOrder } from "../lib/tree.js";

export const state = {
  db: { folders: {}, items: {}, settings: {} },
  thumbs: {},
  open: {},
  query: "",
  busy: new Set(),
  naming: new Set(),
  expanded: new Set(),
  asking: false,
  askError: null,
  askText: null,
  born: null,
  progress: null,
  picked: null,
  renaming: null,
  flat: false,
  itemHeading: "h3",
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
  waiting = pressed || Boolean(state.drag) || Boolean(state.renaming);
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

export function endRename() {
  state.renaming = null;
  return refresh();
}

export function cheaperItems() {
  return Object.values(state.db.items).filter((item) => !item.bought && changeOf(item).direction === "down");
}

export function lastCheck(items) {
  const times = items.filter((item) => !item.bought && item.tracking !== false && item.checkedAt).map((item) => item.checkedAt);
  return times.length ? Math.max(...times) : null;
}

export function canRead(item) {
  return Boolean(state.open[new URL(item.url).hostname]);
}

export function foldersInOrder() {
  return treeOrder(state.db).map(({ folder }) => folder);
}

export function foldersIn(parentId = null) {
  return childrenOf(state.db, parentId);
}

export function itemsOf(folderId) {
  return Object.values(state.db.items).filter((item) => (item.folderId || null) === folderId).sort((a, b) => a.order - b.order);
}

function matches(item, query) {
  const folder = state.db.folders[item.folderId]?.name || "";
  const text = `${item.title} ${item.siteName} ${item.brand || ""} ${item.note || ""} ${folder}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

export function arranged(items, order = null) {
  const { sort, hideBought } = state.db.settings;
  return items
    .filter((item) => !(hideBought && item.bought) && (!state.query || matches(item, state.query)))
    .sort(ORDERS[order || sort] || ORDERS.manual);
}
