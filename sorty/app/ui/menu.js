import { h } from "../../shared/dom.js";

export function openMenu(anchor, entries) {
  document.querySelector(".menu")?.remove();
  const menu = h("div", { class: "menu", role: "menu", popover: "auto" });
  for (const entry of entries.filter(Boolean)) {
    if (entry === "line") {
      menu.append(h("hr"));
      continue;
    }
    const [label, run, tone] = entry;
    menu.append(h("button", { type: "button", role: "menuitem", class: tone || null, onclick: () => {
      menu.hidePopover();
      run();
    } }, label));
  }
  document.body.append(menu);
  menu.addEventListener("toggle", (event) => {
    if (event.newState !== "closed") return;
    menu.remove();
    if (document.activeElement === document.body) anchor.focus();
  });
  menu.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...menu.querySelectorAll("button")];
    buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus();
  });
  menu.showPopover();
  const box = anchor.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.right - menu.offsetWidth), innerWidth - menu.offsetWidth - 8);
  const below = box.bottom + 5;
  const top = below + menu.offsetHeight > innerHeight - 8 ? Math.max(8, box.top - menu.offsetHeight - 5) : below;
  Object.assign(menu.style, { left: `${left}px`, top: `${top}px` });
  menu.querySelector("button").focus();
}
