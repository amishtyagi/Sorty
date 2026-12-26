import { ask, h, icon, plural } from "../../shared/dom.js";
import { changeLine, priceTag } from "../../shared/tag.js";
import { changeOf, formatPrice, totalsOf } from "../../lib/price.js";
import { removeItems, resetStartingPrice, setBought } from "../../lib/actions.js";
import { hostOf, originPattern } from "../../lib/url.js";
import { canRead, itemsOf, repaint, state } from "../state.js";
import { openMenu } from "./menu.js";
import { toast, undoToast } from "./toast.js";
import { pictureOf } from "./picture.js";
import { itemDialog, pickFolderDialog, pickPartnerDialog } from "./dialogs.js";
import { folderMenu } from "./folder-menu.js";

export function folderTile(folder) {
  const items = itemsOf(folder.id);
  const wanted = items.filter((item) => !item.bought);
  const shown = [...wanted, ...items.filter((item) => item.bought)].slice(0, 3);
  const drops = wanted.filter((item) => changeOf(item).direction === "down").length;
  const classes = ["folder", state.naming.has(folder.id) && "naming", state.born === folder.id && "born"].filter(Boolean).join(" ");
  const menu = h("button", { class: "menu-btn", type: "button", "aria-label": `Options for ${folder.name}`, onclick: () => folderMenu(menu, folder) }, icon("more"));
  return h("div", { class: classes, draggable: "true", data: { drop: "folder", id: folder.id, color: folder.color } },
    h("a", { href: `#/folder/${folder.id}`, draggable: "false" },
      h("div", { class: "back" }),
      h("div", { class: "peek", data: { count: shown.length } }, shown.map((item) => h("div", { class: "pic" }, pictureOf(item)))),
      h("div", { class: "front" },
        h("h3", {}, folder.name),
        h("div", { class: "facts" }, h("span", {}, items.length ? plural(items.length, "item") : "Empty"), h("span", {}, totalsOf(wanted)))),
      drops > 0 && h("div", { class: "drops" }, h("span", { class: "tag", data: { direction: "down" } }, h("span", {}, `${drops} cheaper`)))),
    menu);
}

async function toggleBought(item, bought) {
  const { result, undo } = await setBought(item.id, bought);
  if (result.removed) undoToast("Bought and removed", undo);
}

async function remove(item) {
  const { undo } = await removeItems([item.id]);
  undoToast(`Removed ${item.title.slice(0, 50)}`, undo);
}

async function allowStore(item) {
  const granted = await chrome.permissions.request({ origins: [originPattern(item.url)] }).catch(() => false);
  if (!granted) toast(`Sorty needs access to ${hostOf(item.url)} to read its prices.`);
}

const FAILED = {
  gone: "The store no longer has this page.",
  blocked: "The store blocked the check. Open the item to update its price.",
  offline: "Could not reach the store. Check your connection and try again.",
  unread: "No price found on the page. Open the item to update its price.",
  currency: "The store showed another currency, so the price was left alone.",
  unsure: "The price looked very different. Check again to confirm it."
};

export async function checkNow(item) {
  if (!canRead(item)) return allowStore(item);
  state.busy.add(item.id);
  repaint();
  try {
    const { event } = await ask("checkOne", { id: item.id });
    const fresh = (await chrome.storage.local.get("items")).items[item.id];
    if (event) toast(`Price changed from ${formatPrice(event.prev, fresh.currency)} to ${formatPrice(event.next, fresh.currency)}`);
    else toast(FAILED[fresh.status] || "Price checked, no change");
  } catch (problem) {
    toast(problem.message);
  } finally {
    state.busy.delete(item.id);
    repaint();
  }
}

function openItem(item) {
  return state.db.settings.openInNewTab ? { target: "_blank", rel: "noopener noreferrer" } : {};
}

function stateLine(item) {
  if (item.bought) return item.boughtAt ? `Bought ${new Date(item.boughtAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : null;
  if (item.status === "gone") return "Store page not found";
  if (item.status === "unsure") return "Unusual price, checking again soon";
  if (item.tracking === false) return "Price not watched";
  return null;
}

function itemMenu(anchor, item) {
  openMenu(anchor, [
    ["Edit item", () => itemDialog(item)],
    item.tracking !== false && ["Check price now", () => checkNow(item)],
    changeLine(item) && ["Compare from today's price", () => resetStartingPrice(item.id)],
    "line",
    ["Move to folder...", () => pickFolderDialog(item)],
    Object.keys(state.db.items).length > 1 && ["Group with another item...", () => pickPartnerDialog(item)],
    ["Copy link", async () => {
      await navigator.clipboard.writeText(item.url);
      toast("Link copied");
    }],
    "line",
    ["Remove", () => remove(item), "danger"]
  ]);
}

export function itemTile(item, showFolder = false) {
  const change = changeOf(item);
  const line = changeLine(item);
  const note = stateLine(item);
  const folder = state.db.folders[item.folderId];
  const locked = !item.bought && item.tracking !== false && !canRead(item) && item.url.startsWith("https:");
  const classes = ["item", item.bought && "bought", state.busy.has(item.id) && "busy"].filter(Boolean).join(" ");
  const menu = h("button", { class: "menu-btn", type: "button", "aria-label": `Options for ${item.title}`, onclick: () => itemMenu(menu, item) }, icon("more"));
  return h("article", { class: classes, draggable: "true", data: { drop: "item", id: item.id } },
    h("a", { class: "mat", href: item.url, draggable: "false", "aria-label": `Open ${item.title}`, ...openItem(item) },
      pictureOf(item, true),
      item.stock === "out" && !item.bought && h("span", { class: "out" }, "Out of stock"),
      priceTag(item),
      h("span", { class: "pocket", "aria-hidden": "true" }, "Make a folder")),
    menu,
    h("h3", {}, h("a", { href: item.url, draggable: "false", title: item.title, ...openItem(item) }, item.title)),
    h("p", { class: "store" }, item.siteName || hostOf(item.url), showFolder && folder && [" in ", h("a", { href: `#/folder/${folder.id}` }, folder.name)]),
    line && !item.bought && h("p", { class: "moved", data: { direction: change.direction } }, line),
    item.target && !item.bought && h("p", { class: "state" }, item.price && item.price <= item.target ? `At your ${formatPrice(item.target, item.currency)} target` : `Target ${formatPrice(item.target, item.currency)}`),
    note && h("p", { class: "state" }, note),
    item.note && h("p", { class: "jot" }, item.note),
    h("div", { class: "foot" },
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: item.bought, data: { focus: `bought:${item.id}` }, "aria-label": `Bought ${item.title}`, onchange: (event) => toggleBought(item, event.target.checked) }), "Bought"),
      locked ? h("button", { class: "btn", type: "button", onclick: () => allowStore(item) }, item.price ? "Watch price" : "Get price") : null));
}
