import { applyTheme, h, plural } from "../../shared/dom.js";
import { DEFAULT_SETTINGS, updateSettings } from "../../lib/store.js";
import { importBackup, restoreEarlier } from "../../lib/actions.js";
import { downloadModel, modelStatus } from "../../lib/naming.js";
import { loadAccess, refresh, repaint, state } from "../state.js";
import { toast, undoToast } from "../ui/toast.js";

const ALL = "https://*/*";
let model = null;
let download = null;
let allSites = false;

export async function prepareSettings() {
  [model, allSites] = await Promise.all([modelStatus(), chrome.permissions.contains({ origins: [ALL] })]);
}

function row(title, text, control) {
  return h("div", { class: "set" }, h("div", {}, h("strong", {}, title), text && h("small", {}, text)), h("div", { class: "group" }, control));
}

function toggle(key, title, text) {
  return row(title, text, h("input", { class: "switch", type: "checkbox", role: "switch", "aria-label": title, checked: state.db.settings[key], data: { focus: key }, onchange: (event) => updateSettings({ [key]: event.target.checked }) }));
}

function choice(key, title, text, options) {
  return row(title, text, h("select", { class: "input", "aria-label": title, data: { focus: key }, onchange: (event) => {
    const value = typeof DEFAULT_SETTINGS[key] === "number" ? Number(event.target.value) : event.target.value;
    updateSettings({ [key]: value });
    if (key === "theme") applyTheme(value);
  } }, options.map(([value, label]) => h("option", { value, selected: value === state.db.settings[key] }, label))));
}

function modelRow() {
  if (download !== null) return row("Chrome's AI model", `Downloading, ${Math.round(download * 100)}% done. You can keep using Sorty.`);
  if (model === "available") return row("Chrome's AI model", "Ready. It runs on this computer, so your items are never sent anywhere.");
  if (model === "unavailable") return row("Chrome's AI model", "Not available on this computer. Naming and sorting use Sorty's built-in rules instead.");
  return row("Chrome's AI model", "Needs a one-time download of a few gigabytes. Until then, naming and sorting use Sorty's built-in rules.", h("button", { class: "btn", type: "button", onclick: async () => {
    download = 0;
    repaint();
    try {
      await downloadModel((loaded) => {
        download = loaded;
        repaint();
      });
      toast("AI naming and sorting are ready");
    } catch {
      toast("Chrome could not download the model. Check your free disk space and try again.");
    }
    download = null;
    model = await modelStatus();
    repaint();
  } }, "Download"));
}

async function changeAccess(origins, allow) {
  if (allow) await chrome.permissions.request({ origins }).catch(() => false);
  else await chrome.permissions.remove({ origins }).catch(() => false);
  await prepareSettings();
  await loadAccess();
  repaint();
}

function storeRows() {
  const hosts = Object.keys(state.open).sort();
  const all = row("All stores", "Watch prices anywhere you save from, without being asked each time.", h("button", { class: "btn", type: "button", onclick: () => changeAccess([ALL], !allSites) }, allSites ? "Stop" : "Allow all"));
  if (allSites) return [all];
  return [all, ...hosts.map((host) => {
    const count = Object.values(state.db.items).filter((item) => new URL(item.url).hostname === host).length;
    return row(host.replace(/^www\./, ""), plural(count, "item"), h("button", { class: "btn", type: "button", "aria-label": `${state.open[host] ? "Stop watching" : "Allow"} ${host}`, onclick: () => changeAccess([`https://${host}/*`], !state.open[host]) }, state.open[host] ? "Stop" : "Allow"));
  })];
}

function exportBackup() {
  const { folders, items } = state.db;
  const data = { app: "sorty", version: 2, savedAt: new Date().toISOString(), folders: Object.values(folders).sort((a, b) => a.order - b.order), items: Object.values(items).sort((a, b) => a.order - b.order) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  h("a", { href: url, download: `sorty-backup-${data.savedAt.slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function chooseBackup() {
  const input = h("input", { type: "file", accept: "application/json,.json" });
  input.addEventListener("change", async () => {
    try {
      const { result, undo } = await importBackup(JSON.parse(await input.files[0].text()));
      undoToast(result ? `Added ${plural(result, "item")}` : "Everything in that file was already saved", undo);
    } catch (problem) {
      toast(problem instanceof SyntaxError ? "That file is not a Sorty backup." : problem.message);
    }
  });
  input.click();
}

async function eraseAll() {
  if (!confirm("Delete every folder, item and setting? This cannot be undone.")) return;
  await chrome.storage.local.clear();
  state.thumbs = {};
  await refresh();
  toast("Everything was deleted");
}

export function settingsView() {
  return [h("div", { class: "settings" },
    h("h1", {}, "Settings"),
    h("section", {}, h("h2", {}, "Buying"),
      toggle("autoRemoveBought", "Remove items when bought", "Ticking Bought takes the item out of its folder. You get a few seconds to undo."),
      toggle("openInNewTab", "Open items in a new tab")),
    h("section", {}, h("h2", {}, "Prices"),
      choice("checkHours", "Check prices", "Runs while Chrome is open.", [[6, "Every 6 hours"], [12, "Every 12 hours"], [24, "Once a day"], [0, "Only when I ask"]]),
      toggle("notifyDrops", "Notify me when a price drops"),
      toggle("resetOnMove", "Restart the comparison when I move an item", "Green and red then compare with the price on the day it joined its current folder.")),
    h("section", {}, h("h2", {}, "Naming and sorting"),
      toggle("smartNames", "Use AI to name and sort", "Names folders you make by dragging, and helps when you describe how to sort. Names you type are never changed."),
      state.db.settings.smartNames && modelRow()),
    h("section", {}, h("h2", {}, "Stores Sorty can check"), storeRows()),
    h("section", {}, h("h2", {}, "Appearance"),
      choice("theme", "Theme", null, [["system", "Match my computer"], ["light", "Light"], ["dark", "Dark"]])),
    h("section", {}, h("h2", {}, "Your data"),
      state.db.settings.earlier && row("Earlier folders", `Your folders as they were on ${new Date(state.db.settings.earlier.at).toLocaleDateString(undefined, { dateStyle: "medium" })}, before you kept an automatic arrangement.`, [
        h("button", { class: "btn", type: "button", onclick: async () => undoToast("Your earlier folders are back", (await restoreEarlier()).undo) }, "Bring back"),
        h("button", { class: "btn", type: "button", onclick: async () => {
          if (confirm("Delete the saved copy of your earlier folders? This cannot be undone.")) await updateSettings({ earlier: null });
        } }, "Delete copy")]),
      row("Backup", "Everything is stored in this browser only. Save a file to move it or keep it safe.", [h("button", { class: "btn", type: "button", onclick: exportBackup }, "Save backup"), h("button", { class: "btn", type: "button", onclick: chooseBackup }, "Load backup")]),
      row("Delete everything", "Removes all folders, items and settings.", h("button", { class: "btn danger", type: "button", onclick: eraseAll }, "Delete all")))
  )];
}
