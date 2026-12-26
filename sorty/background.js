import { readAll, sweepThumbs } from "./lib/store.js";
import { saveItem, updateItem } from "./lib/actions.js";
import { cacheThumb, checkItem, checkMany, dueItems, fetchReading, hasAccess, itemForUrl, openAndRead, readTab, recordReading } from "./lib/tracker.js";
import { formatPrice } from "./lib/price.js";
import { isWebUrl, originPattern, titleFromUrl } from "./lib/url.js";

const APP = "app/app.html";
const CHECK_ALARM = "check-prices";

async function openApp(hash = "") {
  const url = chrome.runtime.getURL(APP);
  const open = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const found = open.find((context) => context.documentUrl?.startsWith(url));
  if (!found) {
    await chrome.tabs.create({ url: url + hash });
    return;
  }
  await chrome.tabs.update(found.tabId, hash ? { active: true, url: url + hash } : { active: true });
  await chrome.windows.update(found.windowId, { focused: true });
}

async function paintBadge() {
  const { items } = await readAll();
  const count = Object.values(items).filter((item) => item.unseen && !item.bought).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#0A7A48" });
  await chrome.action.setBadgeTextColor({ color: "#FFFFFF" });
  await chrome.action.setBadgeText({ text: count ? String(count) : "" });
}

async function flash(tabId, text, color) {
  await chrome.action.setBadgeBackgroundColor({ color, tabId });
  await chrome.action.setBadgeText({ text, tabId });
  await new Promise((done) => setTimeout(done, 2200));
  await chrome.action.setBadgeText({ text: null, tabId }).catch(() => {});
  await paintBadge();
}

async function notify(events) {
  const { items, settings } = await readAll();
  if (!settings.notifyDrops) return;
  const drops = events.filter((event) => (event.dropped || event.hitTarget) && items[event.id]);
  if (!drops.length) return;
  const iconUrl = chrome.runtime.getURL("icons/icon128.png");
  if (drops.length > 3) {
    const names = drops.slice(0, 3).map((event) => items[event.id].title.slice(0, 40)).join(", ");
    await chrome.notifications.create("drops", { type: "basic", iconUrl, title: `${drops.length} saved items got cheaper`, message: `${names} and ${drops.length - 3} more` });
    return;
  }
  for (const event of drops) {
    const item = items[event.id];
    const title = event.hitTarget ? `Hit your ${formatPrice(item.target, item.currency)} target` : `Now ${formatPrice(event.next, item.currency)}, was ${formatPrice(event.prev, item.currency)}`;
    await chrome.notifications.create(`item:${item.id}`, { type: "basic", iconUrl, title, message: item.title });
  }
}

async function runChecks(ids) {
  const total = ids.length;
  const report = (done) => chrome.runtime.sendMessage({ to: "app", type: "progress", done, total }).catch(() => {});
  if (total) await report(0);
  const events = await checkMany(ids, report);
  await notify(events);
  return events;
}

async function save(product, target) {
  const { result, undo } = await saveItem(product, target);
  await cacheThumb(result.item.id, result.item.image);
  return { ...result, undo };
}

async function saveLink(url, target, hint = {}) {
  if (!isWebUrl(url)) throw new Error("That is not a web link.");
  const open = await hasAccess(url);
  const answer = open ? await fetchReading(url) : {};
  if (answer.status === "gone") throw new Error("That page could not be found. Check the link and try again.");
  if (answer.status === "offline") throw new Error("Could not reach that store. Check your connection and try again.");
  let reading = answer.reading;
  if (open && !reading?.source) reading = (await openAndRead({ url })) || reading;
  if (reading?.isProduct) return save({ ...reading, image: reading.image || hint.image, url, checked: true }, target);
  const saved = await save({ ...hint, url, title: hint.title || reading?.title || titleFromUrl(url), image: hint.image || reading?.image, siteName: reading?.siteName }, target);
  if (hint.title || reading) return saved;
  await updateItem(saved.item.id, { rough: true });
  return saved;
}

const handlers = {
  save: async ({ product, target, tabId }) => {
    const saved = await save(product, target);
    if (tabId) flash(tabId, "✓", "#0A7A48").catch(() => {});
    return saved;
  },
  saveLink: ({ url, target, hint }) => saveLink(url, target, hint),
  check: async ({ ids }) => ({ events: await runChecks(ids) }),
  checkOne: async ({ id }) => {
    const event = await checkItem(id, true);
    if (event) await notify([event]);
    return { event };
  },
  visit: ({ id, reading }) => recordReading(id, reading),
  openApp: ({ hash }) => openApp(hash)
};

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.to !== "background" || !Object.hasOwn(handlers, message.type)) return false;
  Promise.resolve(handlers[message.type](message))
    .then((value) => respond({ ok: true, value: value ?? null }))
    .catch((error) => respond({ ok: false, error: String(error?.message || error) }));
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "save-page", title: "Save this page to Sorty", contexts: ["page", "image"], documentUrlPatterns: ["https://*/*", "http://*/*"] });
    chrome.contextMenus.create({ id: "save-link", title: "Save this link to Sorty", contexts: ["link"], targetUrlPatterns: ["https://*/*", "http://*/*"] });
    chrome.contextMenus.create({ id: "open-app", title: "Open my folders", contexts: ["action"] });
  });
  if (reason === "install") openApp();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "open-app") {
    await openApp();
    return;
  }
  if (!(await readAll()).settings.agreed) {
    await openApp();
    return;
  }
  try {
    if (info.menuItemId === "save-page") {
      const reading = await readTab(tab.id);
      await save({ ...reading, url: tab.url || reading.url, checked: true });
    } else {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["page/reader.js"] });
      const [answer] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (href) => SortyReader.readLink(href), args: [info.linkUrl] });
      await saveLink(info.linkUrl, undefined, answer?.result || {});
    }
    await flash(tab.id, "✓", "#0A7A48");
  } catch {
    await flash(tab.id, "!", "#C62639");
  }
});

chrome.alarms.get(CHECK_ALARM).then((alarm) => {
  if (!alarm) chrome.alarms.create(CHECK_ALARM, { delayInMinutes: 2, periodInMinutes: 30 });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== CHECK_ALARM) return;
  await sweepThumbs();
  const ids = await dueItems();
  if (ids.length) await runChecks(ids);
});

chrome.permissions.onAdded.addListener(async ({ origins = [] }) => {
  if (!origins.length) return;
  const { items } = await readAll();
  const broad = origins.some((origin) => /^(https|\*):\/\/\*\/\*$/.test(origin));
  const opened = Object.values(items).filter((item) => (broad || origins.includes(originPattern(item.url))) && !item.bought);
  const saved = await chrome.storage.local.get(opened.map((item) => `thumb:${item.id}`));
  await runChecks(opened.filter((item) => !item.price || item.status === "locked" || item.rough).map((item) => item.id));
  for (const item of opened) if (!saved[`thumb:${item.id}`]) await cacheThumb(item.id, item.image);
});

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== "complete" || !isWebUrl(tab.url)) return;
  const item = await itemForUrl(tab.url);
  if (!item || item.bought || !(await hasAccess(tab.url))) return;
  const reading = await readTab(tabId, item.selector).catch(() => null);
  if (reading?.source) await recordReading(item.id, reading);
});

chrome.notifications.onClicked.addListener(async (id) => {
  await chrome.notifications.clear(id);
  const { items } = await readAll();
  const item = items[id.replace(/^item:/, "")];
  if (item) await chrome.tabs.create({ url: item.url });
  else await openApp();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.items) paintBadge();
});

paintBadge();
