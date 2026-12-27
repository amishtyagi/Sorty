import { h } from "../../shared/dom.js";
import { restore } from "../../lib/store.js";

const host = () => document.querySelector("#toasts");
let lastUndo = null;

export function toast(text, actions = [], life = 6000) {
  const node = h("div", { class: "toast" }, h("span", {}, text));
  let timer = null;
  const close = () => {
    clearTimeout(timer);
    node.remove();
  };
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(close, life);
  };
  for (const [label, run] of actions) {
    node.append(h("button", { type: "button", onclick: () => {
      close();
      run();
    } }, label));
  }
  node.addEventListener("pointerenter", () => clearTimeout(timer));
  node.addEventListener("pointerleave", arm);
  node.addEventListener("focusin", () => clearTimeout(timer));
  node.addEventListener("focusout", arm);
  host().replaceChildren(node);
  arm();
}

export async function undoLast() {
  if (!lastUndo) return;
  const undo = lastUndo;
  lastUndo = null;
  host().replaceChildren();
  await restore(undo);
  toast("Undone");
}

export function undoToast(text, undo, extra = []) {
  lastUndo = undo;
  toast(text, [...extra, ["Undo", undoLast]], 10000);
}
