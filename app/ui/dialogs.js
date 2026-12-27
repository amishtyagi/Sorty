import { ask, h, icon, plural } from "../../shared/dom.js";
import { FOLDER_COLORS } from "../../lib/store.js";
import { createFolder, deleteFolder, groupItems, moveFolder, moveItems, updateFolder, updateItem } from "../../lib/actions.js";
import { KINDS, kindOf, quickName, smartName } from "../../lib/naming.js";
import { formatPrice } from "../../lib/price.js";
import { isWebUrl, originPattern } from "../../lib/url.js";
import { deepItems, insideOf, pathName, pathTo } from "../../lib/tree.js";
import { foldersInOrder, state } from "../state.js";
import { undoToast } from "./toast.js";
import { announceGroup } from "./grouping.js";
import { pictureOf } from "./picture.js";

function openDialog(build) {
  const dialog = h("dialog");
  const close = () => dialog.close();
  dialog.append(build(close));
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target === dialog) close();
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector("[autofocus]")?.select?.();
}

function ends(close, label, extra) {
  return h("div", { class: "ends" }, extra, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), h("button", { class: "btn main", type: "submit" }, label));
}

export function folderDialog(folder, parentId = null) {
  openDialog((close) => {
    const items = folder ? deepItems(state.db, folder.id) : [];
    const parent = state.db.folders[parentId];
    const name = h("input", { class: "input", value: folder?.name || "", maxlength: 60, required: true, autofocus: true, placeholder: "Winter coats" });
    const suggest = h("button", { class: "btn", type: "button", onclick: async () => {
      suggest.disabled = true;
      name.value = (state.db.settings.smartNames && (await smartName(items))) || quickName(items);
      suggest.disabled = false;
      name.focus();
    } }, icon("spark"), "Suggest");
    const swatches = h("fieldset", { class: "swatches" }, h("legend", {}, "Color"),
      FOLDER_COLORS.map((color) => h("input", { type: "radio", name: "color", value: color, "aria-label": color, data: { color }, checked: color === (folder?.color || FOLDER_COLORS[Object.keys(state.db.folders).length % FOLDER_COLORS.length]) })));
    const submit = async (event) => {
      event.preventDefault();
      if (!name.value.trim()) return;
      const color = swatches.querySelector(":checked").value;
      close();
      if (folder) {
        const next = name.value.trim();
        await updateFolder(folder.id, next === folder.name ? { color } : { name: next, color, named: "user" });
        return;
      }
      const { result } = await createFolder(name.value, parentId);
      await updateFolder(result.id, { color });
    };
    return h("form", { onsubmit: submit },
      h("h2", {}, folder ? "Edit folder" : parent ? `New folder in ${parent.name}` : "New folder"),
      h("label", { class: "field" }, "Name", items.length ? h("div", { class: "with" }, name, suggest) : name),
      swatches,
      ends(close, folder ? "Save changes" : "Create folder"));
  });
}

export function deleteFolderDialog(folder, leave) {
  const count = deepItems(state.db, folder.id).length;
  const nested = insideOf(state.db, folder.id).size - 1;
  const holds = [count && plural(count, "item"), nested && plural(nested, "folder")].filter(Boolean).join(" and ");
  const up = pathTo(state.db, folder.id).at(-2);
  const run = async (keep) => {
    leave();
    const { undo } = await deleteFolder(folder.id, keep);
    undoToast(keep || !holds ? `Deleted ${folder.name}` : `Deleted ${folder.name} and ${holds}`, undo);
  };
  if (!holds) {
    run(true);
    return;
  }
  openDialog((close) => h("form", { onsubmit: (event) => event.preventDefault() },
    h("h2", {}, `Delete ${folder.name}?`),
    h("p", {}, `It holds ${holds}. ${up ? `Keep them and they move up to ${up.name}` : "Keep them and they move out of this folder"}, or delete them too.`),
    h("div", { class: "ends" },
      h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
      h("button", { class: "btn danger", type: "button", onclick: () => { close(); run(false); } }, "Delete everything"),
      h("button", { class: "btn main", type: "button", autofocus: true, onclick: () => { close(); run(true); } }, "Keep contents"))));
}

export function itemDialog(item) {
  openDialog((close) => {
    const title = h("input", { class: "input", value: item.title, maxlength: 220, required: true });
    const note = h("textarea", { class: "input", maxlength: 500, placeholder: "Size, color, who it is for", value: item.note || "" });
    const target = h("input", { class: "input", value: item.target ?? "", inputmode: "decimal", placeholder: "No target" });
    const image = h("input", { class: "input", value: item.image || "", type: "url" });
    const track = h("input", { type: "checkbox", checked: item.tracking !== false });
    const error = h("p", { class: "error", role: "alert", hidden: true });
    const guess = kindOf({ title: item.title })?.group;
    const kind = h("select", { class: "input" }, h("option", { value: "", selected: !item.kind }, guess ? `Automatic (${guess})` : "Automatic"), KINDS.map((name) => h("option", { value: name, selected: item.kind === name }, name)));
    const history = [...(item.history || [])].reverse();
    const submit = async (event) => {
      event.preventDefault();
      const goal = target.value.trim() ? Number(target.value.replace(/[^\d.,]/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/,/g, "")) : null;
      if (goal !== null && !(goal > 0)) {
        error.textContent = "Enter the target price as a number, like 49.99.";
        error.hidden = false;
        return;
      }
      if (image.value && !isWebUrl(image.value)) {
        error.textContent = "The picture link must start with https://.";
        error.hidden = false;
        return;
      }
      const picture = image.value || null;
      close();
      if (picture !== item.image) {
        delete state.thumbs[item.id];
        await chrome.storage.local.remove(`thumb:${item.id}`);
      }
      await updateItem(item.id, { title: title.value.trim() || item.title, note: note.value.trim(), target: goal, kind: kind.value || null, image: picture, tracking: track.checked, rough: false });
    };
    return h("form", { onsubmit: submit },
      h("h2", {}, "Edit item"),
      h("label", { class: "field" }, "Name", title),
      h("label", { class: "field" }, "Note", note),
      h("label", { class: "field" }, "Target price", target, h("small", {}, "Sorty tells you when the price reaches this amount.")),
      h("label", { class: "field" }, "Type", kind, h("small", {}, "Used when Sorty sorts by type.")),
      h("label", { class: "field" }, "Picture link", image),
      h("label", { class: "check" }, track, "Watch this price"),
      history.length > 1 && h("div", { class: "field" }, "Price history",
        h("ul", { class: "history" }, history.map((point) => h("li", {}, h("span", {}, new Date(point.t).toLocaleDateString(undefined, { dateStyle: "medium" })), h("span", {}, formatPrice(point.p, item.currency))))),
        h("small", {}, `Lowest seen: ${formatPrice(item.lowest, item.currency)}`)),
      error,
      ends(close, "Save changes"));
  });
}

export function linkDialog(folderId, url = "") {
  openDialog((close) => {
    const input = h("input", { class: "input", type: "url", required: true, autofocus: true, value: url, placeholder: "https://" });
    const error = h("p", { class: "error", role: "alert", hidden: true });
    const submit = async (event) => {
      event.preventDefault();
      const link = input.value.trim();
      const button = event.target.querySelector("[type=submit]");
      button.disabled = true;
      button.textContent = "Reading page...";
      try {
        if (link.startsWith("https:")) await chrome.permissions.request({ origins: [originPattern(link)] }).catch(() => false);
        const saved = await ask("saveLink", { url: link, target: folderId ? { folderId } : {} });
        close();
        undoToast(saved.already ? "Already saved, so its details were updated" : `Saved ${saved.item.title.slice(0, 50)}`, saved.undo);
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
        button.disabled = false;
        button.textContent = "Save item";
      }
    };
    return h("form", { onsubmit: submit },
      h("h2", {}, "Add by link"),
      h("label", { class: "field" }, "Link to the item", input, h("small", {}, "Chrome may ask you to allow the store so Sorty can read the picture and price.")),
      error,
      ends(close, "Save item"));
  });
}

export function pickFolderDialog(items, after = () => {}) {
  openDialog((close) => {
    const go = async (folderId, name) => {
      close();
      const { undo } = await moveItems(items.map((item) => item.id), folderId);
      after();
      undoToast(folderId ? `Moved to ${name}` : "Moved out of the folder", undo);
    };
    const shared = items.every((item) => item.folderId === items[0].folderId) ? items[0].folderId : null;
    const others = foldersInOrder().filter((folder) => folder.id !== shared);
    return h("form", { onsubmit: (event) => event.preventDefault() },
      h("h2", {}, items.length > 1 ? `Move ${plural(items.length, "item")}` : "Move to folder"),
      others.length ? h("div", { class: "choices" }, others.map((folder) => h("button", { class: "btn", type: "button", data: { color: folder.color }, onclick: () => go(folder.id, folder.name) }, h("span", { class: "dot" }), pathName(state.db, folder.id)))) : h("p", {}, "There are no other folders yet."),
      h("div", { class: "ends" },
        h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
        items.some((item) => item.folderId) && h("button", { class: "btn", type: "button", onclick: () => go(null) }, "Take out of folder")));
  });
}

export function moveFolderDialog(folder) {
  openDialog((close) => {
    const inside = insideOf(state.db, folder.id);
    const parentId = pathTo(state.db, folder.id).at(-2)?.id || null;
    const others = foldersInOrder().filter((other) => !inside.has(other.id) && other.id !== parentId);
    const go = async (target) => {
      close();
      const { undo } = await moveFolder(folder.id, target?.id || null);
      undoToast(target ? `Moved ${folder.name} into ${target.name}` : `Moved ${folder.name} to the top`, undo);
    };
    return h("form", { onsubmit: (event) => event.preventDefault() },
      h("h2", {}, `Move ${folder.name}`),
      others.length ? h("div", { class: "choices" }, others.map((other) => h("button", { class: "btn", type: "button", data: { color: other.color }, onclick: () => go(other) }, h("span", { class: "dot" }), pathName(state.db, other.id)))) : h("p", {}, "There is no other folder to put it in."),
      h("div", { class: "ends" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), parentId && h("button", { class: "btn", type: "button", onclick: () => go(null) }, "Move to the top")));
  });
}

export function pickPartnerDialog(item) {
  openDialog((close) => {
    const others = Object.values(state.db.items).filter((other) => other.id !== item.id).sort((a, b) => Number(Boolean(a.folderId)) - Number(Boolean(b.folderId)) || b.addedAt - a.addedAt);
    return h("form", { onsubmit: (event) => event.preventDefault() },
      h("h2", {}, "Group with"),
      h("p", {}, "Pick an item and both go into a new folder."),
      h("div", { class: "picks" }, others.map((other) => h("button", { class: "pick", type: "button", onclick: async () => {
        close();
        announceGroup(await groupItems([other.id, item.id]));
      } }, h("div", { class: "pic" }, pictureOf(other)), h("span", {}, other.title)))),
      h("div", { class: "ends" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel")));
  });
}
