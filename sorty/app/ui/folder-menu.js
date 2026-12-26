import { removeItems } from "../../lib/actions.js";
import { formatPrice, totalsOf } from "../../lib/price.js";
import { plural } from "../../shared/dom.js";
import { itemsOf } from "../state.js";
import { deleteFolderDialog, folderDialog } from "./dialogs.js";
import { openMenu } from "./menu.js";
import { toast, undoToast } from "./toast.js";

async function openAll(items) {
  if (items.length > 12 && !confirm(`Open ${items.length} tabs?`)) return;
  for (const item of items) await chrome.tabs.create({ url: item.url, active: false });
}

async function copyList(folder, items) {
  const lines = items.map((item) => [item.bought ? "[x]" : "[ ]", item.title, item.price ? `(${formatPrice(item.price, item.currency)})` : "", item.url].filter(Boolean).join(" "));
  const total = totalsOf(items.filter((item) => !item.bought));
  await navigator.clipboard.writeText([folder.name, ...lines, total && `Left to buy: ${total}`].filter(Boolean).join("\n"));
  toast("List copied");
}

async function clearBought(bought) {
  const { undo } = await removeItems(bought.map((item) => item.id));
  undoToast(`Removed ${plural(bought.length, "bought item")}`, undo);
}

export function folderMenu(anchor, folder, leave = () => {}) {
  const items = itemsOf(folder.id);
  const bought = items.filter((item) => item.bought);
  const wanted = items.filter((item) => !item.bought);
  openMenu(anchor, [
    ["Rename or change color", () => folderDialog(folder)],
    items.length > 0 && ["Copy as a list", () => copyList(folder, items)],
    wanted.length > 0 && [`Open ${wanted.length === 1 ? "it" : `all ${wanted.length}`} in tabs`, () => openAll(wanted)],
    bought.length > 0 && ["Remove bought items", () => clearBought(bought)],
    "line",
    ["Delete folder", () => deleteFolderDialog(folder, leave), "danger"]
  ]);
}
