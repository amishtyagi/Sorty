import { mutate, readAll, writeThumb } from "./store.js";
import { applyReading } from "./price.js";
import { keyOf, originPattern } from "./url.js";

const PAGE_TIMEOUT = 20000;
const THUMB_SIZE = 560;
let parser = null;
let parserUsers = 0;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function hasAccess(url) {
  const origin = originPattern(url);
  if (!origin || !url.startsWith("https:")) return Promise.resolve(false);
  return chrome.permissions.contains({ origins: [origin] });
}

async function openParser() {
  parserUsers += 1;
  parser ||= (async () => {
    const open = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
    if (open.length) return;
    await chrome.offscreen.createDocument({ url: "offscreen/offscreen.html", reasons: ["DOM_PARSER"], justification: "Read the product price from a saved store page." });
  })();
  await parser;
}

async function closeParser() {
  parserUsers -= 1;
  if (parserUsers > 0) return;
  parser = null;
  await chrome.offscreen.closeDocument().catch(() => {});
}

async function decode(response) {
  const bytes = await response.arrayBuffer();
  const label = /charset=["']?([\w-]+)/i.exec(response.headers.get("content-type") || "")?.[1] || "utf-8";
  try { return new TextDecoder(label).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

export async function fetchReading(url, selector) {
  let response;
  try {
    response = await fetch(url, { credentials: "include", cache: "no-cache", headers: { Accept: "text/html,application/xhtml+xml" }, signal: AbortSignal.timeout(PAGE_TIMEOUT) });
  } catch {
    return { status: "offline" };
  }
  if (response.status === 404 || response.status === 410) return { status: "gone" };
  if (!response.ok) return { status: "blocked" };
  if (new URL(url).pathname.length > 1 && new URL(response.url).pathname === "/") return { status: "gone" };
  const html = await decode(response);
  await openParser();
  try {
    const answer = await chrome.runtime.sendMessage({ to: "offscreen", html, url: response.url, selector });
    return answer?.reading ? { status: "ok", reading: answer.reading } : { status: "unread" };
  } finally {
    await closeParser();
  }
}

export async function readTab(tabId, selector) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["page/reader.js"] });
  const [answer] = await chrome.scripting.executeScript({ target: { tabId }, func: (hint) => SortyReader.read({ selector: hint }), args: [selector || null] });
  return answer?.result || null;
}

export async function openAndRead(item) {
  const tab = await chrome.tabs.create({ url: item.url, active: false });
  try {
    const limit = Date.now() + PAGE_TIMEOUT;
    while (Date.now() < limit) {
      const { status } = await chrome.tabs.get(tab.id);
      if (status === "complete") break;
      await wait(300);
    }
    await wait(1800);
    return await readTab(tab.id, item.selector);
  } catch {
    return null;
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

export async function cacheThumb(id, imageUrl) {
  if (!imageUrl) return;
  try {
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(PAGE_TIMEOUT) });
    if (!response.ok) return;
    const bitmap = await createImageBitmap(await response.blob());
    const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.86 })).arrayBuffer());
    let binary = "";
    for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
    await writeThumb(id, `data:image/webp;base64,${btoa(binary)}`);
  } catch {
    return;
  }
}

export async function recordReading(id, reading) {
  let imageAdded = null;
  const { result } = await mutate((db) => {
    const item = db.items[id];
    if (!item) return null;
    if (!item.image && reading.image) {
      item.image = reading.image;
      imageAdded = reading.image;
    }
    if (item.rough && reading.title) {
      Object.assign(item, { title: reading.title, siteName: reading.siteName || item.siteName, brand: reading.brand, rough: false });
    }
    return applyReading(item, reading);
  });
  if (imageAdded) await cacheThumb(id, imageAdded);
  return result;
}

async function recordFailure(id, status) {
  await mutate((db) => {
    if (db.items[id]) Object.assign(db.items[id], { status, checkedAt: Date.now() });
  });
}

function isUsable(item, reading) {
  if (!reading) return false;
  if (item.tracking === false) return true;
  if (item.source && item.price) return Boolean(reading.candidates[item.source] || (item.source !== "guess" && reading.source));
  return Boolean(reading.source);
}

export async function checkItem(id, deep = false) {
  const { items } = await readAll();
  const item = items[id];
  if (!item) return null;
  if (!(await hasAccess(item.url))) {
    await recordFailure(id, "locked");
    return null;
  }
  const answer = await fetchReading(item.url, item.selector);
  if (isUsable(item, answer.reading)) return recordReading(id, answer.reading);
  if (deep && answer.status !== "offline" && answer.status !== "gone") {
    const reading = await openAndRead(item);
    if (isUsable(item, reading)) return recordReading(id, reading);
  }
  if (answer.reading) return recordReading(id, answer.reading);
  await recordFailure(id, answer.status);
  return null;
}

export async function checkMany(ids, onProgress = () => {}) {
  const { items } = await readAll();
  const queues = new Map();
  for (const id of ids) {
    if (!items[id]) continue;
    const host = new URL(items[id].url).hostname;
    queues.set(host, [...(queues.get(host) || []), id]);
  }
  const events = [];
  const lanes = [...queues.values()];
  let done = 0;
  const work = async () => {
    while (lanes.length) {
      const lane = lanes.shift();
      for (const id of lane) {
        const event = await checkItem(id).catch(() => null);
        if (event) events.push(event);
        done += 1;
        onProgress(done);
        if (id !== lane.at(-1)) await wait(1200);
      }
    }
  };
  await Promise.all(Array.from({ length: 3 }, work));
  return events;
}

export async function dueItems(limit = 20) {
  const { items, settings } = await readAll();
  if (!settings.checkHours) return [];
  const cutoff = Date.now() - settings.checkHours * 3600000;
  const due = Object.values(items)
    .filter((item) => !item.bought && item.tracking !== false && (item.checkedAt || 0) < cutoff)
    .sort((a, b) => (a.checkedAt || 0) - (b.checkedAt || 0));
  const open = await Promise.all(due.map((item) => hasAccess(item.url)));
  return due.filter((item, index) => open[index]).slice(0, limit).map((item) => item.id);
}

export async function itemForUrl(url) {
  const { items } = await readAll();
  let key;
  try { key = keyOf(url); } catch { return null; }
  return Object.values(items).find((item) => item.key === key) || null;
}
