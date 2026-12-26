import { FOLDER_COLORS, mutate, newId } from "./store.js";
import { cleanUrl, isWebUrl, keyOf } from "./url.js";
import { quickName } from "./naming.js";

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

function addFolder(db, name, named) {
  const folder = {
    id: newId(),
    name: String(name || "").trim().slice(0, 60) || "New folder",
    named,
    color: nextColor(db),
    order: firstOrder(Object.values(db.folders)),
    createdAt: Date.now()
  };
  db.folders[folder.id] = folder;
  return folder;
}

export function createFolder(name, named = "user") {
  return mutate((db) => addFolder(db, name, named));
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
    for (const item of itemsIn(db, id).reverse()) {
      if (keepItems) place(db, item, null);
      else delete db.items[item.id];
    }
    delete db.folders[id];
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

export function setBought(id, bought) {
  return mutate((db) => {
    const item = db.items[id];
    if (!item) return { removed: false };
    if (bought && db.settings.autoRemoveBought) {
      delete db.items[id];
      return { removed: true };
    }
    Object.assign(item, { bought, boughtAt: bought ? Date.now() : null, unseen: false });
    return { removed: false };
  });
}

export function removeItems(ids) {
  return mutate((db) => {
    for (const id of ids) delete db.items[id];
  });
}

export function moveItem(id, folderId) {
  return mutate((db) => {
    if (!db.items[id]) return;
    place(db, db.items[id], db.folders[folderId] ? folderId : null);
  });
}

export function groupItems(draggedId, targetId) {
  return mutate((db) => {
    const dragged = db.items[draggedId];
    const target = db.items[targetId];
    if (!dragged || !target || dragged === target) return null;
    const folder = addFolder(db, quickName([target, dragged]), "quick");
    place(db, dragged, folder.id);
    place(db, target, folder.id);
    return folder;
  });
}

export function reorder(kind, id, neighborId, side) {
  return mutate((db) => {
    const record = db[kind][id];
    const neighbor = db[kind][neighborId];
    if (!record || !neighbor || record === neighbor) return;
    if (kind === "items") record.folderId = neighbor.folderId;
    const row = (kind === "items" ? itemsIn(db, neighbor.folderId) : Object.values(db.folders).sort((a, b) => a.order - b.order)).filter((curr) => curr !== record);
    row.splice(row.indexOf(neighbor) + (side === "after" ? 1 : 0), 0, record);
    row.forEach((curr, index) => { curr.order = index; });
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
    for (const raw of data.folders) {
      const name = text(raw?.name, 60).trim();
      if (!name) continue;
      const same = Object.values(db.folders).find((folder) => folder.name === name);
      const folder = same || addFolder(db, name, "user");
      if (!same && FOLDER_COLORS.includes(raw.color)) folder.color = raw.color;
      folderIds.set(raw.id, folder.id);
    }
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
