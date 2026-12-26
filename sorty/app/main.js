import { holdWhilePressed, onPaint, refresh, repaint, state } from "./state.js";
import { markSeen } from "../lib/actions.js";
import { consentPanel } from "../shared/consent.js";
import { homeView, folderView } from "./views/folders.js";
import { prepareSettings, settingsView } from "./views/settings.js";
import { linkDialog } from "./ui/dialogs.js";
import { enableDrag } from "./ui/drag.js";

const view = document.querySelector("#view");
const search = document.querySelector("#search");

function route() {
  const [, page, id] = location.hash.split("/");
  return { page: page || "home", id };
}

function currentFolder() {
  const { page, id } = route();
  return page === "folder" && state.db.folders[id] ? id : null;
}

function render() {
  const { page, id } = route();
  const focused = view.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const agreed = state.db.settings.agreed;
  document.querySelector("#add-link").hidden = !agreed;
  const nodes = !agreed ? [consentPanel(refresh)] : page === "settings" ? settingsView() : page === "folder" ? folderView(id) : homeView();
  view.replaceChildren(...nodes.filter(Boolean));
  if (focused) view.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  for (const link of document.querySelectorAll("nav a")) {
    if ((link.dataset.tab === "settings") === (page === "settings")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = page === "settings" ? "Settings, Sorty" : page === "folder" && state.db.folders[id] ? `${state.db.folders[id].name}, Sorty` : "Sorty";
}

async function go() {
  document.querySelector("dialog")?.close();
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
  if (state.query && route().page === "settings") location.hash = "#/";
  else render();
});
document.querySelector("#add-link").addEventListener("click", () => linkDialog(currentFolder()));
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.target.closest("input,textarea,select,dialog")) return;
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
