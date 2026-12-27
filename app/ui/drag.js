import { ask, h } from "../../shared/dom.js";
import { groupItems, moveFolder, moveItems, reorder } from "../../lib/actions.js";
import { isWebUrl } from "../../lib/url.js";
import { insideOf, parentOf, pathName } from "../../lib/tree.js";
import { foldersInOrder, refresh, state } from "../state.js";
import { announceGroup } from "./grouping.js";
import { toast, undoToast } from "./toast.js";

const TYPE = "application/x-sorty";
const MARKS = ["over", "before", "after"];
const dock = () => document.querySelector("#dock");
const narrow = matchMedia("(max-width: 860px)");
let marked = null;

function mark(node, name) {
  if (marked && marked !== node) marked.classList.remove(...MARKS);
  marked = node;
  if (!node) return;
  for (const curr of MARKS) node.classList.toggle(curr, curr === name);
}

function showDock(currentFolder) {
  const others = foldersInOrder().filter((folder) => folder.id !== currentFolder);
  dock().replaceChildren(
    h("span", {}, "Move to"),
    h("div", { class: "slot", data: { drop: "out" } }, "Out of folder"),
    ...others.map((folder) => h("div", { class: "slot", data: { drop: "slot", id: folder.id, color: folder.color } }, pathName(state.db, folder.id))));
  dock().hidden = false;
}

function planFolder(node, id, drop, x) {
  const targetId = node.dataset.id || null;
  if (drop === "item" || !state.db.folders[id] || (targetId && insideOf(state.db, id).has(targetId))) return null;
  if (drop === "folder" && x < .22) return { node, name: "before", run: () => reorder("folders", id, targetId, "before") };
  if (drop === "folder" && x > .78) return { node, name: "after", run: () => reorder("folders", id, targetId, "after") };
  if (parentOf(state.db, state.db.folders[id]) === targetId) return null;
  return { node, name: "over", run: async () => {
    const name = state.db.folders[id].name;
    const { undo } = await moveFolder(id, targetId);
    undoToast(targetId ? `Moved ${name} into ${state.db.folders[targetId].name}` : `Moved ${name} to the top`, undo);
  } };
}

function plan(event) {
  const node = event.target.closest?.("[data-drop]");
  if (!node || !state.drag) return null;
  const { kind, id } = state.drag;
  const drop = node.dataset.drop;
  const box = node.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const manual = state.db.settings.sort === "manual" && !state.flat;
  if (kind === "folder") return planFolder(node, id, drop, x);
  if (drop === "item") {
    if (node.dataset.id === id) return null;
    if (manual && x < .2) return { node, name: "before", run: (side) => reorder("items", id, node.dataset.id, side) };
    if (manual && x > .8) return { node, name: "after", run: (side) => reorder("items", id, node.dataset.id, side) };
    return { node, name: "over", run: async () => announceGroup(await groupItems([node.dataset.id, id])) };
  }
  const folderId = drop === "out" ? null : node.dataset.id;
  if ((state.db.items[id]?.folderId || null) === folderId) return null;
  return { node, name: "over", run: async () => {
    const { undo } = await moveItems([id], folderId);
    undoToast(folderId ? `Moved to ${state.db.folders[folderId].name}` : "Moved out of the folder", undo);
  } };
}

function readDrop(data) {
  const url = data.getData("text/uri-list").split("\n").find((line) => line && !line.startsWith("#")) || data.getData("text/plain").trim();
  const page = new DOMParser().parseFromString(data.getData("text/html") || "", "text/html");
  const image = page.querySelector("img");
  const src = isWebUrl(image?.src) ? image.src : null;
  const link = page.querySelector("a[href]");
  const title = (link?.textContent.trim() || image?.alt || "").replace(/\s+/g, " ").slice(0, 220);
  const target = url === src && isWebUrl(link?.href) ? link.href : url;
  return { url: target, isPicture: target === src || /\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(target), hint: { title, image: src } };
}

async function saveDropped(data, folderId) {
  const { url, isPicture, hint } = readDrop(data);
  if (!isWebUrl(url) || isPicture) {
    toast("Drag the item's link or title, not just its picture.");
    return;
  }
  try {
    const saved = await ask("saveLink", { url, hint, target: folderId ? { folderId } : {} });
    undoToast(saved.already ? "Already saved, so its details were updated" : `Saved ${saved.item.title.slice(0, 50)}`, saved.undo);
  } catch (problem) {
    toast(problem.message);
  }
}

export function enableDrag(currentFolder) {
  const incoming = (event) => !state.drag && state.db.settings.agreed && [...event.dataTransfer.types].includes("text/uri-list");
  const finish = () => {
    if (!state.drag) return;
    state.drag = null;
    mark(null);
    dock().hidden = true;
    document.body.classList.remove("dragging");
    document.querySelectorAll(".drag").forEach((node) => node.classList.remove("drag"));
    refresh();
  };

  document.addEventListener("dragstart", (event) => {
    const node = event.target.closest?.("[draggable='true'][data-id]");
    if (!node) return;
    const { drop, id } = node.dataset;
    state.drag = { kind: drop, id };
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData(TYPE, id);
    if (drop === "item") event.dataTransfer.setData("text/uri-list", state.db.items[id].url);
    const picture = node.querySelector(drop === "item" ? ".mat" : "a");
    event.dataTransfer.setDragImage(picture, picture.offsetWidth / 2, picture.offsetHeight / 2);
    setTimeout(() => {
      if (!state.drag) return;
      node.classList.add("drag");
      document.body.classList.add("dragging");
      if (currentFolder() && narrow.matches) showDock(currentFolder());
    });
  });

  document.addEventListener("dragover", (event) => {
    if (incoming(event)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      document.body.classList.add("incoming");
      return;
    }
    const next = plan(event);
    mark(next?.node || null, next?.name);
    if (!next) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  });

  document.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) document.body.classList.remove("incoming");
  });

  document.addEventListener("drop", async (event) => {
    document.body.classList.remove("incoming");
    if (incoming(event)) {
      event.preventDefault();
      await saveDropped(event.dataTransfer, currentFolder());
      return;
    }
    const next = plan(event);
    if (!next) return;
    event.preventDefault();
    finish();
    await next.run(next.name);
  });

  document.addEventListener("dragend", finish);
}
