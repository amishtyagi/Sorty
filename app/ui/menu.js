import { h, icon } from "../../shared/dom.js";

export function openMenu(anchor, entries) {
  document.querySelector(".menu")?.remove();
  const menu = h("div", { class: "menu", role: "menu", popover: "auto" });
  for (const entry of entries.filter(Boolean)) {
    if (entry === "line") {
      menu.append(h("hr"));
      continue;
    }
    if (typeof entry === "string") {
      menu.append(h("p", {}, entry));
      continue;
    }
    const [label, run, options = {}] = entry;
    const choice = options.role ? { role: options.role, "aria-checked": String(Boolean(options.on)) } : { role: "menuitem" };
    menu.append(h("button", { type: "button", class: options.danger ? "danger" : null, ...choice, onclick: () => {
      menu.hidePopover();
      run();
    } }, options.role && h("span", { class: "mark" }, options.on && icon("check")), label));
  }
  document.body.append(menu);
  menu.addEventListener("toggle", (event) => {
    if (event.newState !== "closed") return;
    menu.remove();
    if (document.activeElement === document.body && anchor.isConnected) anchor.focus();
  });
  menu.addEventListener("keydown", (event) => {
    const buttons = [...menu.querySelectorAll("button")];
    const here = buttons.indexOf(document.activeElement);
    const next = { ArrowDown: (here + 1) % buttons.length, ArrowUp: (here - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
  });
  menu.showPopover();
  const box = anchor.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.right - menu.offsetWidth), innerWidth - menu.offsetWidth - 8);
  const below = box.bottom + 4;
  const top = below + menu.offsetHeight > innerHeight - 8 ? Math.max(8, box.top - menu.offsetHeight - 4) : below;
  Object.assign(menu.style, { left: `${left}px`, top: `${top}px` });
  (menu.querySelector("[aria-checked='true']") || menu.querySelector("button")).focus();
}
