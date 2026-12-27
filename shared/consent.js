import { h } from "./dom.js";
import { updateSettings } from "../lib/store.js";

export function consentPanel(onAgree) {
  return h("section", { class: "consent" },
    h("h1", {}, "How Sorty uses your data"),
    h("ul", {},
      h("li", {}, "When you save an item, Sorty reads that page and keeps its link, name, picture and price."),
      h("li", {}, "If you allow a store, Sorty loads your saved pages there to check prices, the same way your browser would, including your cookies for that store."),
      h("li", {}, "Everything stays in this browser. Nothing is sent to the developer, sold or used for ads.")),
    h("button", { class: "btn main", type: "button", onclick: async () => {
      await updateSettings({ agreed: true });
      onAgree();
    } }, "Agree and start"));
}
