import { h, plural } from "../../shared/dom.js";
import { groupItems, removeItems, setBought } from "../../lib/actions.js";
import { repaint, state } from "../state.js";
import { announceGroup } from "./grouping.js";
import { pickFolderDialog } from "./dialogs.js";
import { undoToast } from "./toast.js";

export function stopPicking() {
  if (!state.picked) return;
  state.picked = null;
  repaint();
}

export function startPicking() {
  state.picked = new Set();
  document.querySelector("#toasts").replaceChildren();
  repaint();
}

export function bulkBar(shown) {
  const ids = [...state.picked].filter((id) => state.db.items[id]);
  const items = ids.map((id) => state.db.items[id]);
  const none = !ids.length;
  const everyBought = !none && items.every((item) => item.bought);
  const all = shown.length > 0 && shown.every((item) => state.picked.has(item.id));
  const finish = (text, undo) => {
    stopPicking();
    undoToast(text, undo);
  };
  const selectAll = () => {
    state.picked = new Set(all ? [] : shown.map((item) => item.id));
    repaint();
  };
  const group = async () => {
    const made = await groupItems(ids);
    stopPicking();
    await announceGroup(made);
  };
  const buy = async () => {
    const { result, undo } = await setBought(ids, !everyBought);
    finish(result.removed ? `Bought and removed ${plural(ids.length, "item")}` : `Marked ${plural(ids.length, "item")} as ${everyBought ? "not bought" : "bought"}`, undo);
  };
  const drop = async () => {
    const { undo } = await removeItems(ids);
    finish(`Removed ${plural(ids.length, "item")}`, undo);
  };
  const button = (label, run, disabled, name = "btn") => h("button", { class: name, type: "button", disabled, data: { focus: `bulk:${label}` }, onclick: run }, label);
  return h("div", { class: "bulk", role: "toolbar", "aria-label": "Selected items" },
    h("strong", { "aria-live": "polite" }, none ? "Select items" : `${ids.length} selected`),
    button(all ? "Clear" : "Select all", selectAll, false),
    h("div", { class: "bulk-actions" },
      button("Make a folder", group, ids.length < 2, "btn main"),
      button("Move", () => pickFolderDialog(items, stopPicking), none),
      button(everyBought ? "Mark not bought" : "Mark bought", buy, none),
      button("Remove", drop, none)),
    button("Done", stopPicking, false, "btn"));
}
