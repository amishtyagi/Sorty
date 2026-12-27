import { h, icon } from "../../shared/dom.js";
import { deepItems, pathTo } from "../../lib/tree.js";
import { cheaperItems, foldersIn, repaint, state } from "../state.js";

function link(href, name, label, active, extra = {}, tail = null) {
  return h("a", { href, draggable: "false", "aria-current": active ? "page" : null, ...extra }, icon(name), h("span", { class: "label" }, label), tail);
}

function branch(folder, depth, currentId, path) {
  const kids = foldersIn(folder.id);
  const open = state.expanded.has(folder.id) || path.has(folder.id);
  const toggle = () => {
    if (!state.expanded.delete(folder.id)) state.expanded.add(folder.id);
    repaint();
  };
  const row = h("li", { style: `--depth:${depth}` },
    h("div", { class: "twig" },
      kids.length > 0 && !path.has(folder.id) && h("button", { type: "button", class: "twist", "aria-expanded": String(open), "aria-label": `Folders inside ${folder.name}`, onclick: toggle }, icon(open ? "down" : "next")),
      h("a", { href: `#/folder/${folder.id}`, draggable: "false", "aria-current": folder.id === currentId ? "page" : null, data: { drop: "slot", id: folder.id, color: folder.color } }, h("span", { class: "dot" }), h("span", { class: "label" }, folder.name), h("span", { class: "size" }, String(deepItems(state.db, folder.id).length)))));
  if (open && kids.length) row.append(h("ul", {}, kids.map((kid) => branch(kid, depth + 1, currentId, path))));
  return row;
}

export function paintRail(page, id) {
  const nav = document.querySelector("#nav");
  if (!state.db.settings.agreed) {
    nav.replaceChildren();
    return;
  }
  const active = nav.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.getAttribute("href") ? "href" : "aria-label";
  const focused = active?.getAttribute(key);
  const cheaper = cheaperItems().length;
  const folders = foldersIn();
  const current = page === "folder" ? id : null;
  const path = new Set(pathTo(state.db, current).map((folder) => folder.id));
  nav.replaceChildren(...[
    link("#/", "folder", "Folders", page === "home" || page === "auto", { data: { drop: "out" } }),
    link("#/cheaper", "drop", "Cheaper now", page === "cheaper", {}, cheaper > 0 && h("span", { class: "count" }, String(cheaper))),
    folders.length > 0 && h("div", { class: "rail-folders" },
      h("h2", {}, "Your folders"),
      h("ul", {}, folders.map((folder) => branch(folder, 0, current, path)))),
    h("a", { class: "last", href: "#/settings", draggable: "false", "aria-current": page === "settings" ? "page" : null }, icon("gear"), h("span", { class: "label" }, "Settings"))
  ].filter(Boolean));
  if (focused) nav.querySelector(`[${key}="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}
