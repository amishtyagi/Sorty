import { h, icon } from "../../shared/dom.js";
import { state } from "../state.js";

export function pictureOf(item, words = false) {
  const none = () => h("span", { class: "none" }, icon("image"), words && h("span", {}, "No picture yet"));
  const cached = state.thumbs[item.id];
  if (!cached && !item.image) return none();
  const img = h("img", { src: cached || item.image, alt: "", draggable: "false", referrerpolicy: "no-referrer", decoding: cached ? "sync" : "async" });
  img.addEventListener("error", () => img.replaceWith(none()));
  return img;
}
