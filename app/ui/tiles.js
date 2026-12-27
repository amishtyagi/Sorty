import { ask, h, icon, plural } from "../../shared/dom.js";
import { changeLine, priceTag } from "../../shared/tag.js";
import { changeOf, formatPrice, totalsOf } from "../../lib/price.js";
import { removeItems, resetStartingPrice, setBought } from "../../lib/actions.js";
import { hostOf, originPattern } from "../../lib/url.js";
import { deepItems } from "../../lib/tree.js";
import { canRead, foldersIn, repaint, state } from "../state.js";
import { openMenu } from "./menu.js";
import { toast, undoToast } from "./toast.js";
import { pictureOf } from "./picture.js";
import { itemDialog, pickFolderDialog, pickPartnerDialog } from "./dialogs.js";
import { folderMenu } from "./folder-menu.js";

function tile({ name, color, items, folders = 0, href, classes = "", data = {}, draggable = "false" }, menu) {
  const wanted = items.filter((item) => !item.bought);
  const shown = [...wanted, ...items.filter((item) => item.bought)].slice(0, 3);
  const drops = wanted.filter((item) => changeOf(item).direction === "down").length;
  const total = totalsOf(wanted);
  const count = items.length ? plural(items.length, "item") : folders ? plural(folders, "folder") : "Empty";
  return h("div", { class: `folder ${classes}`, draggable, data: { color, ...data } },
    h("a", { href, draggable: "false" },
      h("div", { class: "back" }),
      h("div", { class: "peek", data: { count: shown.length } }, shown.map((item) => h("div", { class: "pic" }, pictureOf(item)))),
      h("div", { class: "front" },
        h("h2", { class: "name" }, name),
        h("div", { class: "facts" }, h("span", { class: "count" }, count, total && h("span", { class: "total" }, `, ${total}`)), drops > 0 && h("span", { class: "tag", data: { direction: "down" } }, `${drops} cheaper`)))),
    menu);
}

export function folderTile(folder) {
  const classes = [state.naming.has(folder.id) && "naming", state.born === folder.id && "born"].filter(Boolean).join(" ");
  const menu = h("button", { class: "menu-btn", type: "button", "aria-label": `Options for ${folder.name}`, onclick: () => folderMenu(menu, folder) }, icon("more"));
  return tile({ name: folder.name, color: folder.color, items: deepItems(state.db, folder.id), folders: foldersIn(folder.id).length, href: `#/folder/${folder.id}`, classes, draggable: "true", data: { drop: "folder", id: folder.id } }, menu);
}

export function autoTile(group) {
  return tile({ name: group.name, color: group.color, items: group.items, href: `#/auto/${encodeURIComponent(group.key)}` });
}

async function toggleBought(item, bought) {
  const { result, undo } = await setBought([item.id], bought);
  if (result.removed) undoToast("Bought and removed", undo);
}

async function remove(item) {
  const { undo } = await removeItems([item.id]);
  undoToast(`Removed ${item.title.slice(0, 50)}`, undo);
}

async function allowStore(item) {
  const granted = await chrome.permissions.request({ origins: [originPattern(item.url)] }).catch(() => false);
  if (granted) toast(`Watching prices at ${hostOf(item.url)}`);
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
  const watchable = !item.bought && item.tracking !== false && item.url.startsWith("https:");
  openMenu(anchor, [
    ["Edit item", () => itemDialog(item)],
    watchable && [canRead(item) ? "Check price now" : "Watch price", () => checkNow(item)],
    changeLine(item) && [`Use ${formatPrice(item.price, item.currency)} as the starting price`, () => resetStartingPrice(item.id)],
    "line",
    ["Move to folder...", () => pickFolderDialog([item])],
    Object.keys(state.db.items).length > 1 && ["Group with another item...", () => pickPartnerDialog(item)],
    ["Copy link", async () => {
      await navigator.clipboard.writeText(item.url);
      toast("Link copied");
    }]
  ]);
}

export function togglePick(id) {
  if (!state.picked.delete(id)) state.picked.add(id);
  repaint();
}

export function itemTile(item, showFolder = false) {
  const picking = Boolean(state.picked);
  const chosen = picking && state.picked.has(item.id);
  const line = !item.bought && changeLine(item);
  const note = stateLine(item);
  const folder = state.db.folders[item.folderId];
  const needsPrice = !item.price && !item.bought && item.tracking !== false && !canRead(item) && item.url.startsWith("https:");
  const classes = ["item", item.bought && "bought", chosen && "chosen", state.busy.has(item.id) && "busy"].filter(Boolean).join(" ");
  const menu = h("button", { class: "menu-btn", type: "button", "aria-label": `Options for ${item.title}`, onclick: () => itemMenu(menu, item) }, icon("more"));
  const picture = [pictureOf(item, true), item.stock === "out" && !item.bought && h("span", { class: "out" }, "Out of stock"), priceTag(item)];
  const mat = picking
    ? h("label", { class: "mat" }, picture, h("span", { class: "pick-box check" }, h("input", { type: "checkbox", checked: chosen, "aria-label": `Select ${item.title}`, data: { focus: `pick:${item.id}` }, onchange: () => togglePick(item.id) })))
    : h("a", { class: "mat", href: item.url, draggable: "false", "aria-label": `Open ${item.title}`, ...openItem(item) }, picture, h("span", { class: "pocket", "aria-hidden": "true" }, "Make a folder"));
  return h("article", { class: classes, draggable: picking ? "false" : "true", data: { drop: "item", id: item.id } },
    mat,
    !picking && menu,
    h(state.itemHeading, { class: "name" }, picking ? item.title : h("a", { href: item.url, draggable: "false", title: item.title, ...openItem(item) }, item.title)),
    h("p", { class: "store" }, item.siteName || hostOf(item.url), showFolder && folder && [" in ", h("a", { href: `#/folder/${folder.id}` }, folder.name)]),
    line && h("p", { class: "state" }, line),
    item.target && !item.bought && h("p", { class: "state" }, item.price && item.price <= item.target ? `At your ${formatPrice(item.target, item.currency)} target` : `Target ${formatPrice(item.target, item.currency)}`),
    note && h("p", { class: "state" }, note),
    needsPrice && !picking && h("button", { class: "text-btn", type: "button", onclick: () => allowStore(item) }, "Get price"),
    item.note && h("p", { class: "jot" }, icon("note"), h("span", {}, item.note)),
    !picking && h("div", { class: "foot" },
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: item.bought, data: { focus: `bought:${item.id}` }, "aria-label": `Bought ${item.title}`, onchange: (event) => toggleBought(item, event.target.checked) }), "Bought"),
      h("button", { class: "quiet-btn", type: "button", title: "Remove", "aria-label": `Remove ${item.title}`, onclick: () => remove(item) }, icon("trash"))));
}
