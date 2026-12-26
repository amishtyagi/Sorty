import { h } from "../../shared/dom.js";
import { restore } from "../../lib/store.js";

const host = () => document.querySelector("#toasts");

export function toast(text, actions = [], life = 7000) {
  const node = h("div", { class: "toast" }, h("span", {}, text));
  let timer = null;
  const close = () => {
    clearTimeout(timer);
    node.remove();
  };
  const arm = () => { timer = setTimeout(close, life); };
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
  host().replaceChildren();
  host().append(node);
  arm();
}

export function undoToast(text, undo, extra = []) {
  toast(text, [...extra, ["Undo", () => restore(undo)]]);
}
