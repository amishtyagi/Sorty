import { ask, h, icon, plural } from "../../shared/dom.js";
import { updateSettings } from "../../lib/store.js";
import { totalsOf } from "../../lib/price.js";
import { arranged, canRead, foldersInOrder, itemsOf, state } from "../state.js";
import { folderTile, itemTile } from "../ui/tiles.js";
import { folderDialog, linkDialog } from "../ui/dialogs.js";
import { folderMenu } from "../ui/folder-menu.js";
import { toast } from "../ui/toast.js";

const SORT_NAMES = { manual: "Your order", newest: "Newest first", drop: "Biggest price drop", low: "Price, low to high", high: "Price, high to low", name: "Name" };

function tools(items) {
  const { sort, hideBought } = state.db.settings;
  const watched = items.filter((item) => !item.bought && item.tracking !== false && canRead(item));
  const check = async () => {
    try {
      const { events } = await ask("check", { ids: watched.map((item) => item.id) });
      toast(events.length ? `${plural(events.length, "price")} changed` : "Prices checked, nothing changed");
    } catch (problem) {
      toast(problem.message);
    }
  };
  return h("div", { class: "side" },
    items.some((item) => item.bought) && h("label", { class: "check" }, h("input", { type: "checkbox", checked: hideBought, data: { focus: "hide" }, onchange: (event) => updateSettings({ hideBought: event.target.checked }) }), "Hide bought"),
    items.length > 1 && h("label", {}, h("span", { class: "sr" }, "Sort items"),
      h("select", { class: "input", data: { focus: "sort" }, onchange: (event) => updateSettings({ sort: event.target.value }) }, Object.entries(SORT_NAMES).map(([value, label]) => h("option", { value, selected: value === sort }, label)))),
    watched.length > 0 && h("button", { class: "btn", type: "button", data: { focus: "check" }, disabled: Boolean(state.progress), onclick: check }, icon("refresh"), state.progress ? `Checking ${Math.min(state.progress.done + 1, state.progress.total)} of ${state.progress.total}` : "Check prices"));
}

function accessNotice() {
  const closed = Object.values(state.db.items).filter((item) => !item.bought && item.tracking !== false && item.url.startsWith("https:") && !canRead(item));
  const stores = new Set(closed.map((item) => new URL(item.url).hostname));
  if (!stores.size) return null;
  const allow = () => chrome.permissions.request({ origins: [...stores].map((host) => `https://${host}/*`) });
  return h("div", { class: "notice" },
    h("p", {}, `Prices are not being watched at ${stores.size === 1 ? [...stores][0].replace(/^www\./, "") : plural(stores.size, "store")}.`),
    h("button", { class: "btn main", type: "button", onclick: allow }, "Watch prices"));
}

function searchView() {
  const found = arranged(Object.values(state.db.items));
  return [
    h("div", { class: "head" }, h("h1", {}, `Results for "${state.query}"`), tools(found)),
    found.length ? h("div", { class: "items" }, found.map((item) => itemTile(item, true))) : h("p", { class: "quiet" }, "No saved items match. Try a store, a brand or a folder name.")
  ];
}

export function homeView() {
  if (state.query) return searchView();
  const folders = foldersInOrder();
  const loose = itemsOf(null);
  if (!folders.length && !loose.length) {
    return [h("div", { class: "empty" },
      h("h1", {}, "Save the first thing you want"),
      h("ol", {},
        h("li", {}, "Pin Sorty: click the puzzle piece in Chrome's toolbar, then the pin next to Sorty."),
        h("li", {}, "Open the page of anything you want to buy."),
        h("li", {}, "Click the Sorty icon, then Save item. The picture and price come with it.")),
      h("button", { class: "btn main", type: "button", onclick: () => linkDialog(null) }, "Add by link"))];
  }
  const shown = arranged(loose);
  return [
    accessNotice(),
    h("section", {},
      h("div", { class: "head" }, h("h1", {}, "Folders"), h("div", { class: "side" }, h("button", { class: "btn", type: "button", onclick: () => folderDialog(null) }, icon("plus"), "New folder"))),
      folders.length ? h("div", { class: "folders" }, folders.map(folderTile)) : h("p", { class: "quiet" }, loose.length > 1 ? "Drag one item onto another to make your first folder. It names itself." : "Save one more item, then drag one onto the other to make a folder.")),
    loose.length > 0 && h("section", {},
      h("div", { class: "head" }, h("h2", {}, "Not in a folder"), tools(loose)),
      shown.length ? h("div", { class: "items" }, shown.map((item) => itemTile(item))) : h("p", { class: "quiet" }, "Everything here is bought and hidden."))
  ];
}

export function folderView(id) {
  const folder = state.db.folders[id];
  if (!folder) {
    return [h("div", { class: "empty" }, h("h1", {}, "This folder was deleted"), h("a", { class: "btn main", href: "#/", style: "text-decoration:none" }, "Back to folders"))];
  }
  if (state.query) return searchView();
  const items = itemsOf(id);
  const wanted = items.filter((item) => !item.bought);
  const shown = arranged(items);
  const facts = [plural(items.length, "item"), items.length > wanted.length && `${items.length - wanted.length} bought`, wanted.length > 0 && totalsOf(wanted) && `${totalsOf(wanted)} left to buy`].filter(Boolean).join(", ");
  const menu = h("button", { class: "btn square", type: "button", "aria-label": "Folder options", onclick: () => folderMenu(menu, folder, () => { location.hash = "#/"; }) }, icon("more"));
  const side = tools(items);
  side.append(menu);
  return [
    h("a", { class: "crumb", href: "#/", data: { drop: "out" } }, icon("back"), "All folders"),
    h("div", { class: "head", data: { color: folder.color } }, h("h1", {}, h("button", { class: "title-btn", type: "button", title: "Rename", onclick: () => folderDialog(folder) }, folder.name)), side),
    h("p", { class: "sum" }, facts),
    items.length ? (shown.length ? h("div", { class: "items" }, shown.map((item) => itemTile(item))) : h("p", { class: "quiet" }, "Everything here is bought and hidden.")) : h("div", { class: "empty" }, h("h2", {}, "Nothing in here yet"), h("p", {}, "Pick this folder when you save an item, or drag items onto it from the main page."), h("button", { class: "btn main", type: "button", onclick: () => linkDialog(id) }, "Add by link"))
  ];
}
