import { ask, h, icon, plural, timeAgo } from "../../shared/dom.js";
import { updateSettings } from "../../lib/store.js";
import { keepArrangement, restoreEarlier, setKinds, updateFolder } from "../../lib/actions.js";
import { autoGroups, planFor, readRequest } from "../../lib/arrange.js";
import { kindOf, modelStatus, smartKinds, smartPlan } from "../../lib/naming.js";
import { deepItems, pathTo } from "../../lib/tree.js";
import { changeOf, totalsOf } from "../../lib/price.js";
import { arranged, canRead, cheaperItems, endRename, foldersIn, itemsOf, lastCheck, repaint, state } from "../state.js";
import { autoTile, folderTile, itemTile } from "../ui/tiles.js";
import { folderDialog, linkDialog } from "../ui/dialogs.js";
import { folderMenu } from "../ui/folder-menu.js";
import { openMenu } from "../ui/menu.js";
import { bulkBar, startPicking } from "../ui/bulk.js";
import { toast, undoToast } from "../ui/toast.js";

const SORT_NAMES = { manual: "Your order", newest: "Newest first", drop: "Biggest price drop", low: "Price, low to high", high: "Price, high to low", name: "Name" };

async function checkAll(items) {
  try {
    const { events } = await ask("check", { ids: items.map((item) => item.id) });
    toast(events.length ? `${plural(events.length, "price")} changed` : "Prices checked, nothing changed");
  } catch (problem) {
    toast(problem.message);
  }
}

function viewMenu(anchor, items) {
  const { sort, hideBought } = state.db.settings;
  openMenu(anchor, [
    "Sort by",
    ...Object.entries(SORT_NAMES).map(([value, label]) => [label, () => updateSettings({ sort: value }), { role: "menuitemradio", on: value === sort }]),
    items.some((item) => item.bought) && "line",
    items.some((item) => item.bought) && ["Hide bought items", () => updateSettings({ hideBought: !hideBought }), { role: "menuitemcheckbox", on: hideBought }]
  ]);
}

function tools(items, extra) {
  const watched = items.filter((item) => !item.bought && item.tracking !== false && canRead(item));
  const { sort, hideBought } = state.db.settings;
  const label = hideBought && items.some((item) => item.bought) ? `${SORT_NAMES[sort]}, bought hidden` : SORT_NAMES[sort];
  const view = h("button", { class: "btn", type: "button", "aria-haspopup": "menu", data: { focus: "view" }, onclick: () => viewMenu(view, items) }, h("span", { class: "sr" }, "Sort: "), h("span", { class: "sort-name" }, label), icon("down"));
  return h("div", { class: "side" },
    items.length > 1 && view,
    items.length > 1 && h("button", { class: "btn", type: "button", data: { focus: "select" }, onclick: startPicking }, "Select"),
    watched.length > 0 && h("button", { class: "btn", type: "button", "aria-label": "Check prices", title: "Check prices", data: { focus: "check" }, disabled: Boolean(state.progress), onclick: () => checkAll(watched) }, icon("refresh"), h("span", { class: "long" }, state.progress ? `Checking ${Math.min(state.progress.done + 1, state.progress.total)} of ${state.progress.total}` : "Check prices")),
    extra);
}

function grid(items, showFolder, emptyText) {
  if (!items.length) return h("p", { class: "quiet" }, emptyText);
  return h("div", { class: "items" }, items.map((item) => itemTile(item, showFolder)));
}

function withBulk(shown, nodes) {
  return state.picked ? [...nodes, bulkBar(shown)] : nodes;
}

function watchNotice() {
  const skipped = state.db.settings.unwatched;
  const closed = Object.values(state.db.items).filter((item) => !item.bought && item.tracking !== false && item.url.startsWith("https:") && !canRead(item));
  const stores = [...new Set(closed.map((item) => new URL(item.url).hostname))].filter((host) => !skipped.includes(host));
  if (!stores.length) return null;
  const names = stores.length === 1 ? stores[0].replace(/^www\./, "") : plural(stores.length, "store");
  return h("div", { class: "notice" },
    h("p", {}, h("strong", {}, `Watch prices at ${names}?`), ` Sorty checks them for you and says when one drops. Chrome will ask you to allow ${stores.length === 1 ? "the store" : "the stores"}.`),
    h("div", { class: "pair" },
      h("button", { class: "btn main", type: "button", onclick: () => chrome.permissions.request({ origins: stores.map((host) => `https://${host}/*`) }) }, "Watch prices"),
      h("button", { class: "btn", type: "button", onclick: () => updateSettings({ unwatched: [...skipped, ...stores] }) }, "Not now")));
}

function searchView() {
  state.flat = true;
  state.itemHeading = "h2";
  const found = arranged(Object.values(state.db.items));
  return withBulk(found, [
    h("div", { class: "head" }, h("h1", {}, `Results for "${state.query}"`), tools(found)),
    grid(found, true, "No saved items match. Try a store, a brand or a folder name.")
  ]);
}

export function cheaperView() {
  if (state.query) return searchView();
  state.flat = true;
  state.itemHeading = "h2";
  const items = cheaperItems().sort((a, b) => changeOf(b).percent - changeOf(a).percent);
  const checked = lastCheck(Object.values(state.db.items));
  return withBulk(items, [
    h("div", { class: "head" }, h("div", {}, h("h1", {}, "Cheaper now"), h("p", { class: "sum" }, ["Prices below what they were when you added the item.", checked && `Last checked ${timeAgo(checked)}.`].filter(Boolean).join(" "))),
      items.length > 1 && h("div", { class: "side" }, h("button", { class: "btn", type: "button", onclick: startPicking }, "Select"))),
    items.length ? grid(items, true) : h("div", { class: "empty small" }, h("h2", {}, "Nothing is cheaper yet"), h("p", {}, "When a price drops, the item shows up here with a green tag, whichever folder it is in."), h("a", { class: "btn", href: "#/" }, "Back to folders"))
  ]);
}

function firstRun() {
  return [h("div", { class: "empty" },
    h("img", { src: "art/first-folder.svg", width: 300, height: 191, alt: "" }),
    h("div", {},
      h("h1", {}, "Save the first thing you want"),
      h("ol", {},
        h("li", {}, "Click the puzzle piece in Chrome's toolbar, then the pin next to Sorty."),
        h("li", {}, "Open the page of anything you want to buy."),
        h("li", {}, "Click the Sorty icon, then Save item. The picture and price come with it.")),
      h("p", {}, "Already have a link?"),
      h("button", { class: "btn main", type: "button", onclick: () => linkDialog(null) }, "Add by link")))];
}

const MODES = { mine: "My folders", store: "By store", type: "By type", custom: "Describe it" };
const EXAMPLES = ["Under $50, $50 to $150, over $150", "By color", "Winter, summer, gifts", "By brand, cheapest first"];
const tried = new Set();

function modeSwitch() {
  const { arrange } = state.db.settings;
  return h("fieldset", { class: "seg" }, h("legend", { class: "sr" }, "Arrange items"),
    Object.entries(MODES).map(([value, label]) => h("label", {}, h("input", { type: "radio", name: "arrange", value, checked: value === arrange, data: { focus: `mode:${value}` }, onchange: () => {
      state.askError = null;
      updateSettings({ arrange: value });
    } }), h("span", {}, label))));
}

async function sortByRequest(text) {
  const items = Object.values(state.db.items);
  const { plan, summary, loose } = readRequest(text, items);
  state.askError = null;
  state.asking = true;
  repaint();
  const smart = loose && state.db.settings.smartNames ? await smartPlan(text, items) : null;
  if (smart && plan?.order) smart.order = plan.order;
  state.asking = false;
  if (!smart && !plan) {
    state.askError = "Sorty could not work that out. Try a store, brand, type, color, price, month or a list of folder names, like the examples here.";
    repaint();
    return;
  }
  await updateSettings({ arrange: "custom", custom: { text, plan: smart || plan, summary: smart ? smart.names.join(", ") : summary } });
}

function requestForm() {
  const { custom } = state.db.settings;
  const input = h("input", { class: "input", id: "request", maxlength: 200, required: true, autocomplete: "off", value: state.askText ?? custom?.text ?? "", placeholder: "Under $50, $50 to $150, over $150", data: { focus: "request" }, "aria-describedby": "request-help", oninput: () => { state.askText = input.value; } });
  const submit = (event) => {
    event.preventDefault();
    if (input.value.trim()) sortByRequest(input.value.trim());
  };
  return h("form", { class: "request", onsubmit: submit },
    h("label", { for: "request" }, "How should your items be sorted?"),
    h("div", { class: "with" }, input, h("button", { class: "btn main", type: "submit", disabled: state.asking }, state.asking ? "Sorting..." : "Sort")),
    h("div", { class: "examples", id: "request-help" }, h("span", {}, "Try"), EXAMPLES.map((example) => h("button", { class: "text-btn", type: "button", onclick: () => {
      state.askText = example;
      sortByRequest(example);
    } }, example))),
    state.askError && h("p", { class: "error", role: "alert" }, state.askError));
}

async function fillGaps(mode) {
  if (!state.db.settings.smartNames) return;
  const items = Object.values(state.db.items);
  const plan = planFor(state.db.settings, mode);
  const missing = items.filter((item) => !tried.has(`${mode}:${item.id}`) && (mode === "type" ? !kindOf(item) : plan?.by === "ai" && !plan.picks[item.id]));
  if (!missing.length) return;
  missing.forEach((item) => tried.add(`${mode}:${item.id}`));
  if ((await modelStatus()) !== "available") return;
  if (mode === "type") {
    await setKinds(await smartKinds(missing));
    return;
  }
  const { custom } = state.db.settings;
  const next = await smartPlan(custom.text, missing, custom.plan);
  if (next) await updateSettings({ custom: { ...custom, plan: next } });
}

async function keepGroups() {
  const { result, undo } = await keepArrangement();
  if (result) undoToast(`Made ${plural(result, "folder")}. Your earlier folders are saved.`, undo);
}

async function bringBack() {
  const { undo } = await restoreEarlier();
  undoToast("Your earlier folders are back", undo);
}

function sortedHow() {
  const { arrange, custom } = state.db.settings;
  if (arrange !== "custom") return `Sorted by ${arrange}.`;
  if (!custom) return "";
  return `Sorted ${["ai", "words"].includes(custom.plan.by) ? "into" : "by"} ${custom.summary}.`;
}

function arrangedHome(mode) {
  const plan = planFor(state.db.settings);
  const groups = autoGroups(state.db);
  const whole = plan?.by === "none";
  fillGaps(mode);
  state.flat = true;
  state.itemHeading = "h2";
  const shown = whole ? arranged(Object.values(state.db.items), plan.order) : [];
  const about = sortedHow();
  return withBulk(shown, [
    h("div", { class: "head" }, h("h1", {}, "Folders"), modeSwitch(), groups.length > 0 && !whole && h("div", { class: "side" }, h("button", { class: "btn", type: "button", onclick: keepGroups }, "Make these my folders"))),
    mode === "custom" && requestForm(),
    groups.length > 0 && h("p", { class: "sum about" }, `${about} Your own folders have not changed.`),
    whole ? grid(shown, true, "Everything here is bought and hidden.") : h("div", { class: "folders" }, groups.map(autoTile))
  ]);
}

export function autoView(key) {
  if (state.query) return searchView();
  const { arrange } = state.db.settings;
  const group = autoGroups(state.db).find((curr) => curr.key === key);
  if (!group) return [h("div", { class: "empty small" }, h("h1", {}, "Nothing is sorted here now"), h("a", { class: "btn main", href: "#/" }, "Back to folders"))];
  state.flat = true;
  state.itemHeading = "h2";
  const shown = arranged(group.items, planFor(state.db.settings).order);
  const total = totalsOf(group.items.filter((item) => !item.bought));
  return withBulk(shown, [
    h("nav", { class: "crumbs", "aria-label": "Breadcrumb" }, h("a", { class: "crumb", href: "#/" }, icon("back"), MODES[arrange])),
    h("div", { class: "head" }, h("div", {}, h("h1", {}, group.name), h("p", { class: "sum" }, `${[plural(group.items.length, "item"), total && `${total} left to buy`].filter(Boolean).join(", ")}. ${sortedHow()}`)), tools(group.items)),
    grid(shown, true, "Everything here is bought and hidden.")
  ]);
}

export function homeView() {
  if (state.query) return searchView();
  state.flat = false;
  state.itemHeading = "h3";
  const folders = foldersIn();
  const loose = itemsOf(null);
  if (!Object.keys(state.db.folders).length && !loose.length) return firstRun();
  const { arrange, earlier } = state.db.settings;
  if (arrange !== "mine" && Object.keys(state.db.items).length) return [watchNotice(), ...arrangedHome(arrange)];
  const shown = arranged(loose);
  const hint = loose.length > 1 ? "Drag one item onto another to make your first folder. It names itself." : "Save one more item, then drag one onto the other to make a folder.";
  return withBulk(shown, [
    watchNotice(),
    h("section", {},
      h("div", { class: "head" }, h("h1", {}, "Folders"), modeSwitch(), h("div", { class: "side" },
        earlier && h("button", { class: "btn", type: "button", onclick: bringBack }, "Bring back earlier folders"),
        h("button", { class: "btn", type: "button", onclick: () => folderDialog(null) }, icon("plus"), "New folder"))),
      folders.length ? h("div", { class: "folders" }, folders.map(folderTile)) : h("p", { class: "quiet" }, hint)),
    loose.length > 0 && h("section", {},
      h("div", { class: "head" }, h("h2", {}, "Not in a folder"), tools(loose)),
      grid(shown, false, "Everything here is bought and hidden."))
  ]);
}

function folderTitle(folder) {
  if (state.renaming !== folder.id) {
    return h("h1", {}, h("button", { class: "title-btn", type: "button", title: "Rename", data: { focus: "title" }, onclick: () => {
      repaintWith(() => { state.renaming = folder.id; });
      const input = document.querySelector(".title-input");
      input.focus();
      input.select();
    } }, folder.name));
  }
  let closed = false;
  const finish = async (save) => {
    if (closed) return;
    closed = true;
    const name = input.value.trim();
    if (save && name && name !== folder.name) await updateFolder(folder.id, { name, named: "user" });
    await endRename();
    document.querySelector(".title-btn")?.focus();
  };
  const input = h("input", { class: "title-input", value: folder.name, maxlength: 60, "aria-label": "Folder name", onblur: () => finish(true), onkeydown: (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  } });
  return h("h1", {}, input);
}

function repaintWith(change) {
  change();
  const { renaming } = state;
  const node = document.querySelector(".title-btn").closest("h1");
  node.replaceWith(folderTitle(state.db.folders[renaming]));
}

export function folderView(id) {
  const folder = state.db.folders[id];
  if (!folder) return [h("div", { class: "empty small" }, h("h1", {}, "This folder was deleted"), h("a", { class: "btn main", href: "#/" }, "Back to folders"))];
  if (state.query) return searchView();
  state.flat = false;
  state.itemHeading = "h2";
  const items = itemsOf(id);
  const all = deepItems(state.db, id);
  const folders = foldersIn(id);
  const path = pathTo(state.db, id);
  const wanted = all.filter((item) => !item.bought);
  const shown = arranged(items);
  const total = totalsOf(wanted);
  const checked = lastCheck(all);
  const counts = [plural(all.length, "item"), folders.length > 0 && plural(folders.length, "folder"), all.length > wanted.length && `${all.length - wanted.length} bought`, total && `${total} left to buy`].filter(Boolean).join(", ");
  const menu = h("button", { class: "btn square", type: "button", "aria-label": "Folder options", data: { focus: "folder-menu" }, onclick: () => folderMenu(menu, folder, () => { location.hash = path.length > 1 ? `#/folder/${path.at(-2).id}` : "#/"; }) }, icon("more"));
  const empty = h("div", { class: "empty small" }, h("h2", {}, "Nothing in here yet"), h("p", {}, "Pick this folder when you save an item, or drag items onto it."), h("button", { class: "btn main", type: "button", onclick: () => linkDialog(id) }, "Add by link"));
  return withBulk(shown, [
    h("nav", { class: "crumbs", "aria-label": "Breadcrumb" },
      h("a", { class: "crumb", href: "#/", data: { drop: "out" } }, icon("back"), "All folders"),
      path.slice(0, -1).map((parent) => h("a", { class: "crumb", href: `#/folder/${parent.id}`, data: { drop: "slot", id: parent.id } }, icon("next"), parent.name))),
    h("div", { class: "head", data: { color: folder.color } },
      h("div", {}, folderTitle(folder), h("p", { class: "sum" }, `${counts}.${checked ? ` Prices checked ${timeAgo(checked)}.` : ""}`)),
      tools(all, [h("button", { class: "btn wide", type: "button", onclick: () => folderDialog(null, id) }, icon("plus"), "New folder"), menu])),
    folders.length > 0 && h("div", { class: "folders" }, folders.map(folderTile)),
    items.length ? grid(shown, false, "Everything here is bought and hidden.") : !folders.length && empty
  ]);
}
