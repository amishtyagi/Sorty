import { holdWhilePressed, onPaint, refresh, repaint, state } from "./state.js";
import { markSeen } from "../lib/actions.js";
import { consentPanel } from "../shared/consent.js";
import { autoView, cheaperView, folderView, homeView } from "./views/folders.js";
import { prepareSettings, settingsView } from "./views/settings.js";
import { linkDialog } from "./ui/dialogs.js";
import { enableDrag } from "./ui/drag.js";
import { paintRail } from "./ui/rail.js";
import { stopPicking } from "./ui/bulk.js";
import { undoLast } from "./ui/toast.js";

const view = document.querySelector("#view");
const search = document.querySelector("#search");
const bar = document.querySelector("#bar");

function route() {
  const [, page, id] = location.hash.split("/");
  return { page: page || "home", id };
}

function currentFolder() {
  const { page, id } = route();
  return page === "folder" && state.db.folders[id] ? id : null;
}

function nodesFor(page, id) {
  if (!state.db.settings.agreed) return [consentPanel(refresh)];
  if (page === "settings") return settingsView();
  if (page === "cheaper") return cheaperView();
  if (page === "folder") return folderView(id);
  if (page === "auto") return autoView(decodeURIComponent(id || ""));
  return homeView();
}

function titleFor(page, id) {
  if (page === "settings") return "Settings, Sorty";
  if (page === "cheaper") return "Cheaper now, Sorty";
  if (page === "folder" && state.db.folders[id]) return `${state.db.folders[id].name}, Sorty`;
  return "Sorty";
}

function render() {
  const { page, id } = route();
  const focused = view.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  bar.hidden = !state.db.settings.agreed || page === "settings" || !Object.keys(state.db.items).length;
  view.replaceChildren(...nodesFor(page, id).filter(Boolean));
  if (focused) view.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  paintRail(page, id);
  document.title = titleFor(page, id);
}

async function go() {
  document.querySelector("dialog")?.close();
  state.picked = null;
  state.renaming = null;
  if (route().page === "settings") await prepareSettings();
  render();
  scrollTo(0, 0);
}

async function clearBadge() {
  if (document.visibilityState !== "visible") return;
  if (Object.values(state.db.items).some((item) => item.unseen)) await markSeen();
}

onPaint(render);
holdWhilePressed();
enableDrag(currentFolder);
if (new URLSearchParams(location.search).get("view") === "settings" && !location.hash) history.replaceState(null, "", "app.html#/settings");

search.addEventListener("input", () => {
  state.query = search.value.trim();
  render();
});
document.querySelector("#add-link").addEventListener("click", () => linkDialog(currentFolder()));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !document.querySelector("dialog,.menu")) stopPicking();
  if (event.target.closest("input:not([type=checkbox]),textarea,select,dialog")) return;
  if (event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey) && !event.shiftKey) {
    event.preventDefault();
    undoLast();
  }
  if (event.key !== "/" || bar.hidden) return;
  event.preventDefault();
  search.focus();
});
window.addEventListener("hashchange", () => {
  if (state.query) {
    state.query = "";
    search.value = "";
  }
  go();
});
document.addEventListener("visibilitychange", clearBadge);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const [key, change] of Object.entries(changes)) if (key.startsWith("thumb:") && change.newValue) state.thumbs[key.slice(6)] = change.newValue;
  refresh();
});
chrome.permissions.onAdded.addListener(refresh);
chrome.permissions.onRemoved.addListener(refresh);
chrome.runtime.onMessage.addListener((message) => {
  if (message?.to !== "app" || message.type !== "progress") return;
  state.progress = message.done < message.total ? message : null;
  repaint();
});

await refresh();
await go();
await clearBadge();
