import { h } from "./dom.js";
import { changeOf, formatPrice, percentText } from "../lib/price.js";

export function priceTag(item) {
  if (!(item.price > 0)) return null;
  const change = changeOf(item);
  const moved = change.direction === "down" || change.direction === "up";
  const words = moved ? `, ${change.direction} ${percentText(change.percent)} since you added it` : "";
  return h("span", { class: "tag", data: { direction: change.direction } },
    h("span", {}, formatPrice(item.price, item.currency)),
    moved && h("span", { class: "arrow", "aria-hidden": "true" }),
    moved && h("span", { class: "percent", "aria-hidden": "true" }, percentText(change.percent)),
    moved && h("span", { class: "sr" }, words)
  );
}

export function changeLine(item) {
  const change = changeOf(item);
  if (change.direction !== "down" && change.direction !== "up") return null;
  return `${formatPrice(change.amount, item.currency)} ${change.direction === "down" ? "less" : "more"} than ${formatPrice(item.basePrice, item.currency)} when added`;
}
