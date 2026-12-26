import { applyTheme, ask, h, icon } from "../shared/dom.js";
import { consentPanel } from "../shared/consent.js";
import { changeLine, priceTag } from "../shared/tag.js";
import { readAll } from "../lib/store.js";
import { moveItem, resetStartingPrice } from "../lib/actions.js";
import { matchFolder, quickName } from "../lib/naming.js";
import { formatPrice } from "../lib/price.js";
import { hostOf, isWebUrl, keyOf, originPattern } from "../lib/url.js";

const view = document.querySelector("#view");
const NEW = "new";
const NONE = "none";
let tab = null;
let db = null;

function show(...nodes) {
  view.replaceChildren(...nodes.filter(Boolean));
}

function message(title, text, extra) {
  show(h("div", { class: "message" }, h("h1", {}, title), h("p", { class: "note" }, text), extra));
}

async function readPage(selector) {
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["page/reader.js"] });
  const [answer] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (hint) => SortyReader.read({ selector: hint }), args: [selector || null] });
  return answer.result;
}

function folderSelect(chosen, suggestedId) {
  const folders = Object.values(db.folders).sort((a, b) => a.order - b.order);
  return h("select", { class: "input", id: "folder" },
    h("option", { value: NONE, selected: chosen === NONE }, "No folder yet"),
    folders.map((folder) => h("option", { value: folder.id, selected: chosen === folder.id }, folder.id === suggestedId ? `${folder.name} (best match)` : folder.name)),
    h("option", { value: NEW }, "New folder...")
  );
}

function photo(product, onPick) {
  const images = product.images?.length ? product.images : product.image ? [product.image] : [];
  let index = Math.max(0, images.indexOf(product.image));
  const box = h("div", { class: "photo" });
  const paint = () => {
    if (!images.length) {
      box.replaceChildren(h("div", { class: "none" }, icon("image"), h("span", {}, "No picture found")));
      return;
    }
    const turn = (step) => () => {
      index = (index + step + images.length) % images.length;
      onPick(images[index]);
      paint();
    };
    const many = images.length > 1;
    box.replaceChildren(...[
      h("img", { src: images[index], alt: "", referrerpolicy: "no-referrer" }),
      many && h("button", { class: "btn turn prev", type: "button", "aria-label": "Previous picture", onclick: turn(-1) }, icon("back")),
      many && h("button", { class: "btn turn next", type: "button", "aria-label": "Next picture", onclick: turn(1) }, icon("next")),
      many && h("span", { class: "spot" }, `${index + 1} of ${images.length}`)
    ].filter(Boolean));
  };
  paint();
  return box;
}

function matchSource(product, amount) {
  if (amount === product.price) return { price: amount, source: product.source, tracking: true };
  const source = Object.keys(product.candidates).find((key) => product.candidates[key]?.amount === amount);
  if (source) return { price: amount, source, tracking: true };
  return { price: amount, source: null, tracking: amount === null };
}

async function saveForm(product) {
  const origin = tab.url.startsWith("https:") ? originPattern(tab.url) : null;
  const allowed = origin ? await chrome.permissions.contains({ origins: [origin] }) : true;
  const suggestedId = matchFolder(product, db);
  let image = product.image;
  const title = h("input", { class: "input", id: "title", value: product.title, required: true, maxlength: 220 });
  const price = h("input", { class: "input", id: "price", value: product.price ?? "", inputmode: "decimal", placeholder: "None found" });
  const folder = folderSelect(suggestedId || NONE, suggestedId);
  const name = h("input", { class: "input", id: "name", maxlength: 60, placeholder: quickName([product]) });
  const nameField = h("label", { class: "field", hidden: true }, "Folder name", name, h("small", {}, "Leave it empty to use the suggested name."));
  const track = h("input", { type: "checkbox", checked: true });
  const error = h("p", { class: "error", role: "alert", hidden: true });
  const submit = h("button", { class: "btn main", type: "submit" }, "Save item");
  folder.addEventListener("change", () => {
    nameField.hidden = folder.value !== NEW;
    if (!nameField.hidden) name.focus();
  });

  const save = async (event) => {
    event.preventDefault();
    const typed = price.value.trim() ? SortyReader.parsePrice(price.value, tab.url, false) : null;
    if (price.value.trim() && !typed) {
      error.textContent = "Enter the price as a number, like 49.99.";
      error.hidden = false;
      price.focus();
      return;
    }
    submit.disabled = true;
    const target = folder.value === NEW ? { newFolder: true, name: name.value } : { folderId: folder.value === NONE ? null : folder.value };
    const choice = matchSource(product, typed?.amount ?? null);
    const saving = ask("save", { tabId: tab.id, product: { ...product, ...choice, currency: product.currency || typed?.currency, url: tab.url, title: title.value, image, checked: true }, target });
    if (origin && !allowed && track.checked) chrome.permissions.request({ origins: [origin] }).catch(() => {});
    try {
      done(await saving, choice.price !== null && !choice.tracking);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      submit.disabled = false;
    }
  };

  show(
    photo(product, (picked) => { image = picked; }),
    h("form", { onsubmit: save },
      !product.isProduct && h("p", { class: "note" }, "This does not look like a product page. You can still save it."),
      h("label", { class: "field" }, "Name", title),
      h("div", { class: "row" },
        h("label", { class: "field" }, "Price", h("div", { class: "money" }, price, product.currency && h("span", {}, product.currency))),
        h("label", { class: "field" }, "Folder", folder)
      ),
      nameField,
      origin && !allowed && h("label", { class: "check" }, track, h("span", {}, "Watch for price changes", h("small", {}, `Chrome will ask you to allow ${hostOf(tab.url)}.`))),
      error,
      submit
    )
  );
}

function done({ item, folder }, untracked) {
  show(h("div", { class: "done", tabindex: "-1" },
    h("h1", {}, folder ? `Saved to ${folder.name}` : "Saved"),
    untracked && h("p", { class: "note" }, "You typed your own price, so Sorty will not track this one."),
    h("button", { class: "btn main", type: "button", onclick: () => openAt(folder) }, folder ? "Open folder" : "See saved items")
  ));
  view.querySelector(".btn.main").focus();
}

async function openAt(folder) {
  await ask("openApp", { hash: folder ? `#/folder/${folder.id}` : "#/" });
  window.close();
}

async function savedView(item) {
  const product = await readPage(item.selector).catch(() => null);
  if (product?.source) await ask("visit", { id: item.id, reading: product });
  db = await readAll();
  const fresh = db.items[item.id];
  if (!fresh) return saveForm(product);
  const folder = folderSelect(fresh.folderId || NONE);
  folder.querySelector(`[value="${NEW}"]`).remove();
  folder.addEventListener("change", () => moveItem(item.id, folder.value === NONE ? null : folder.value));
  const box = photo({ image: fresh.image, images: fresh.image ? [fresh.image] : [] }, () => {});
  const tag = priceTag(fresh);
  if (tag) box.append(tag);
  const line = changeLine(fresh);
  show(box, h("form", { onsubmit: (event) => event.preventDefault() },
    h("h1", { style: "font-size:20px" }, "Already saved"),
    h("p", { class: "note" }, line || (fresh.price ? `Still ${formatPrice(fresh.price, fresh.currency)}, the same as when you added it.` : "No price found on this page.")),
    h("label", { class: "field" }, "Folder", folder),
    line && h("button", { class: "btn", type: "button", onclick: async () => {
      await resetStartingPrice(item.id);
      savedView(item);
    } }, "Compare from today's price"),
    h("button", { class: "btn main", type: "button", onclick: () => openAt(db.folders[folder.value]) }, "Show in my folders")
  ));
}

async function start() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  document.querySelector("#open-app").addEventListener("click", () => openAt(null));
  document.querySelector("#open-panel").addEventListener("click", async () => {
    await chrome.sidePanel.open({ windowId: tab.windowId });
    window.close();
  });
  db = await readAll();
  applyTheme(db.settings.theme);
  if (!db.settings.agreed) show(consentPanel(load));
  else await load();
}

async function load() {
  if (!isWebUrl(tab?.url)) return message("Nothing to save here", "Go to the page of something you want to buy, then click Sorty again.");
  const saved = Object.values(db.items).find((item) => item.key === keyOf(tab.url));
  if (saved) return savedView(saved);
  message("Reading the page...", "Finding the picture and price.");
  try {
    await saveForm(await readPage());
  } catch {
    message("Chrome blocks this page", "Extensions cannot read this one. Try the item's page on the store's own site.");
  }
}

start();
