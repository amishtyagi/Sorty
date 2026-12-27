import { FOLDER_COLORS, mutate, newId } from "./store.js";
import { cleanUrl, isWebUrl, keyOf } from "./url.js";
import { KINDS, quickName } from "./naming.js";
import { autoGroups } from "./arrange.js";
import { childrenOf, insideOf, parentOf } from "./tree.js";

function itemsIn(db, folderId) {
  return Object.values(db.items).filter((item) => item.folderId === folderId).sort((a, b) => a.order - b.order);
}

function firstOrder(records) {
  return records.reduce((low, curr) => Math.min(low, curr.order), 1) - 1;
}

function nextColor(db) {
  const used = Object.values(db.folders).map((folder) => folder.color);
  const counts = FOLDER_COLORS.map((color) => used.filter((other) => other === color).length);
  return FOLDER_COLORS[counts.indexOf(Math.min(...counts))];
}

function place(db, item, folderId) {
  if (item.folderId === folderId) return;
  item.order = firstOrder(itemsIn(db, folderId));
  item.folderId = folderId;
  if (db.settings.resetOnMove && folderId) resetBase(item);
}

function resetBase(item) {
  item.basePrice = item.price;
  item.baseAt = Date.now();
  item.unseen = false;
}

function addFolder(db, name, named, parentId = null) {
  const folder = {
    id: newId(),
    name: String(name || "").trim().slice(0, 60) || "New folder",
    named,
    color: nextColor(db),
    parentId: db.folders[parentId] ? parentId : null,
    order: firstOrder(childrenOf(db, db.folders[parentId] ? parentId : null)),
    createdAt: Date.now()
  };
  db.folders[folder.id] = folder;
  return folder;
}

export function createFolder(name, parentId = null) {
  return mutate((db) => addFolder(db, name, "user", parentId));
}

export function moveFolder(id, parentId = null) {
  return mutate((db) => {
    const folder = db.folders[id];
    const target = db.folders[parentId] ? parentId : null;
    if (!folder || (target && insideOf(db, id).has(target)) || parentOf(db, folder) === target) return;
    folder.order = firstOrder(childrenOf(db, target));
    folder.parentId = target;
  });
}

export function updateFolder(id, patch) {
  return mutate((db) => {
    if (!db.folders[id]) return null;
    return Object.assign(db.folders[id], patch);
  });
}

export function applySmartName(id, prevName, name) {
  return mutate((db) => {
    const folder = db.folders[id];
    if (!folder || folder.named === "user" || folder.name !== prevName) return null;
    return Object.assign(folder, { name, named: "smart" });
  });
}

export function deleteFolder(id, keepItems) {
  return mutate((db) => {
    if (!db.folders[id]) return;
    if (keepItems) {
      const parentId = parentOf(db, db.folders[id]);
      for (const item of itemsIn(db, id).reverse()) place(db, item, parentId);
      for (const child of childrenOf(db, id).reverse()) Object.assign(child, { order: firstOrder(childrenOf(db, parentId)), parentId });
      delete db.folders[id];
      return;
    }
    const inside = insideOf(db, id);
    for (const item of Object.values(db.items)) if (inside.has(item.folderId)) delete db.items[item.id];
    for (const folderId of inside) delete db.folders[folderId];
  });
}

export function saveItem(product, target = {}) {
  return mutate((db) => {
    if (!isWebUrl(product.url)) throw new Error("Sorty can only save web pages.");
    const now = Date.now();
    const key = keyOf(product.url);
    const existing = Object.values(db.items).find((item) => item.key === key);
    const price = product.price > 0 ? product.price : null;
    const fields = {
      url: cleanUrl(product.url),
      key,
      title: String(product.title || "").trim().slice(0, 220) || new URL(product.url).hostname,
      brand: product.brand || null,
      siteName: product.siteName || new URL(product.url).hostname.replace(/^www\./, ""),
      image: isWebUrl(product.image) ? product.image : null,
      price,
      basePrice: price,
      lowest: price,
      currency: product.currency || null,
      source: product.source || null,
      selector: product.selector || null,
      tracking: product.tracking !== false,
      stock: product.stock || null,
      status: price ? "ok" : "new",
      pending: null,
      unseen: false,
      baseAt: now,
      checkedAt: product.checked ? now : null
    };
    let item = existing;
    if (item) {
      const history = [...(item.history || []), ...(price && price !== item.price ? [{ t: now, p: price }] : [])];
      if (!price) for (const name of ["price", "basePrice", "lowest", "currency", "source", "selector", "status"]) delete fields[name];
      if (!fields.image) delete fields.image;
      if (fields.lowest) fields.lowest = Math.min(fields.lowest, item.lowest || fields.lowest);
      Object.assign(item, fields, { history: history.slice(-120), bought: false, boughtAt: null });
    } else {
      item = { id: newId(), ...fields, history: price ? [{ t: now, p: price }] : [], addedAt: now, bought: false, boughtAt: null, note: "", target: null, folderId: null, order: firstOrder(itemsIn(db, null)) };
      db.items[item.id] = item;
    }
    let folder = null;
    if (target.newFolder) {
      const typed = String(target.name || "").trim();
      folder = addFolder(db, typed || quickName([item]), typed ? "user" : "quick");
      place(db, item, folder.id);
    } else if (target.folderId !== undefined) {
      folder = db.folders[target.folderId] || null;
      place(db, item, folder?.id || null);
    }
    return { item, folder: db.folders[item.folderId] || null, already: Boolean(existing) };
  });
}

export function updateItem(id, patch) {
  return mutate((db) => {
    if (!db.items[id]) return null;
    return Object.assign(db.items[id], patch);
  });
}

export function resetStartingPrice(id) {
  return mutate((db) => {
    if (db.items[id]) resetBase(db.items[id]);
  });
}

export function setBought(ids, bought) {
  return mutate((db) => {
    const removed = bought && db.settings.autoRemoveBought;
    for (const id of ids) {
      if (!db.items[id]) continue;
      if (removed) delete db.items[id];
      else Object.assign(db.items[id], { bought, boughtAt: bought ? Date.now() : null, unseen: false });
    }
    return { removed };
  });
}

export function removeItems(ids) {
  return mutate((db) => {
    for (const id of ids) delete db.items[id];
  });
}

export function moveItems(ids, folderId) {
  return mutate((db) => {
    for (const id of [...ids].reverse()) if (db.items[id]) place(db, db.items[id], db.folders[folderId] ? folderId : null);
  });
}

export function groupItems(ids) {
  return mutate((db) => {
    const items = [...new Set(ids)].map((id) => db.items[id]).filter(Boolean);
    if (items.length < 2) return null;
    const shared = items.every((item) => item.folderId === items[0].folderId) ? items[0].folderId : null;
    const folder = addFolder(db, quickName(items), "quick", shared);
    for (const item of [...items].reverse()) place(db, item, folder.id);
    return folder;
  });
}

export function reorder(kind, id, neighborId, side) {
  return mutate((db) => {
    const record = db[kind][id];
    const neighbor = db[kind][neighborId];
    if (!record || !neighbor || record === neighbor) return;
    if (kind === "folders" && insideOf(db, id).has(neighborId)) return;
    if (kind === "items") record.folderId = neighbor.folderId;
    else record.parentId = parentOf(db, neighbor);
    const row = (kind === "items" ? itemsIn(db, neighbor.folderId) : childrenOf(db, parentOf(db, neighbor))).filter((curr) => curr !== record);
    row.splice(row.indexOf(neighbor) + (side === "after" ? 1 : 0), 0, record);
    row.forEach((curr, index) => { curr.order = index; });
  });
}

export function keepArrangement() {
  return mutate((db) => {
    const groups = autoGroups(db);
    if (!groups.length) return 0;
    const folders = Object.values(db.folders);
    const handmade = folders.some((folder) => folder.named !== "auto");
    if (!db.settings.earlier || handmade) {
      db.settings.earlier = {
        at: Date.now(),
        folders: structuredClone(db.folders),
        places: Object.fromEntries(Object.values(db.items).map((item) => [item.id, { folderId: item.folderId, order: item.order }]))
      };
    }
    db.folders = {};
    groups.forEach((group, index) => {
      const folder = addFolder(db, group.name, "auto");
      Object.assign(folder, { color: group.color, order: index });
      group.items.forEach((item, order) => Object.assign(item, { folderId: folder.id, order }));
    });
    db.settings.arrange = "mine";
    return groups.length;
  });
}

export function restoreEarlier() {
  return mutate((db) => {
    const { earlier } = db.settings;
    if (!earlier) return;
    db.folders = structuredClone(earlier.folders);
    for (const item of Object.values(db.items)) {
      const spot = earlier.places[item.id];
      item.folderId = spot && db.folders[spot.folderId] ? spot.folderId : null;
      if (spot) item.order = spot.order;
    }
    db.settings.earlier = null;
    db.settings.arrange = "mine";
  });
}

export function setKinds(kinds) {
  return mutate((db) => {
    for (const [id, kind] of Object.entries(kinds)) if (db.items[id] && KINDS.includes(kind)) db.items[id].kind = kind;
  });
}

export function markSeen() {
  return mutate((db) => {
    for (const item of Object.values(db.items)) item.unseen = false;
  });
}

const text = (value, limit) => (typeof value === "string" ? value.slice(0, limit) : "");
const amount = (value) => (typeof value === "number" && value > 0 && Number.isFinite(value) ? value : null);
const code = (value) => (/^[A-Z]{3}$/.test(value) ? value : null);

export function importBackup(data) {
  return mutate((db) => {
    if (data?.app !== "sorty" || !Array.isArray(data.folders) || !Array.isArray(data.items)) throw new Error("That file is not a Sorty backup.");
    const folderIds = new Map();
    const waiting = new Map(data.folders.filter((raw) => text(raw?.name, 60).trim()).map((raw) => [raw.id, raw]));
    const addWithParents = (raw) => {
      waiting.delete(raw.id);
      if (waiting.has(raw.parentId)) addWithParents(waiting.get(raw.parentId));
      const name = text(raw.name, 60).trim();
      const parentId = folderIds.get(raw.parentId) || null;
      const same = childrenOf(db, parentId).find((folder) => folder.name === name);
      const folder = same || addFolder(db, name, "user", parentId);
      if (!same) folder.order = childrenOf(db, parentId).length;
      if (!same && FOLDER_COLORS.includes(raw.color)) folder.color = raw.color;
      folderIds.set(raw.id, folder.id);
    };
    for (const raw of [...waiting.values()]) if (waiting.has(raw.id)) addWithParents(raw);
    const keys = new Set(Object.values(db.items).map((item) => item.key));
    let added = 0;
    for (const raw of data.items) {
      if (!isWebUrl(raw?.url) || keys.has(keyOf(raw.url))) continue;
      const folderId = folderIds.get(raw.folderId) || null;
      const item = {
        id: newId(),
        url: cleanUrl(raw.url),
        key: keyOf(raw.url),
        title: text(raw.title, 220) || new URL(raw.url).hostname,
        brand: text(raw.brand, 60) || null,
        siteName: text(raw.siteName, 60),
        image: isWebUrl(raw.image) ? raw.image : null,
        price: amount(raw.price),
        basePrice: amount(raw.basePrice) || amount(raw.price),
        lowest: amount(raw.lowest) || amount(raw.price),
        currency: code(raw.currency),
        source: ["site", "jsonld", "meta", "micro", "guess"].includes(raw.source) ? raw.source : null,
        selector: text(raw.selector, 600) || null,
        tracking: raw.tracking !== false,
        stock: ["in", "out"].includes(raw.stock) ? raw.stock : null,
        status: amount(raw.price) ? "ok" : "new",
        pending: null,
        unseen: false,
        history: (Array.isArray(raw.history) ? raw.history : []).filter((point) => amount(point?.p) && amount(point?.t)).map((point) => ({ t: point.t, p: point.p })).slice(-120),
        addedAt: amount(raw.addedAt) || Date.now(),
        baseAt: amount(raw.baseAt) || Date.now(),
        checkedAt: null,
        bought: raw.bought === true,
        boughtAt: amount(raw.boughtAt),
        note: text(raw.note, 500),
        kind: KINDS.includes(raw.kind) ? raw.kind : null,
        target: amount(raw.target),
        folderId,
        order: itemsIn(db, folderId).length
      };
      keys.add(item.key);
      db.items[item.id] = item;
      added += 1;
    }
    return added;
  });
}
