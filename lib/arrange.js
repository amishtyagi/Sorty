import { changeOf, formatPrice } from "./price.js";
import { kindOf } from "./naming.js";
import { hostOf } from "./url.js";

const COLORS = ["sky", "bubblegum", "sunflower", "aqua", "lilac", "peach"];
const HUES = [
  ["Black", /\b(black|jet|onyx|noir)\b/], ["White", /\b(white|ivory|cream|off[- ]white)\b/], ["Gray", /\b(gr[ae]y|charcoal|slate|heather)\b/],
  ["Silver", /\b(silver|chrome|stainless|steel)\b/], ["Gold", /\b(gold|golden|brass)\b/], ["Blue", /\b(blue|navy|cobalt|indigo|azure|teal|denim)\b/],
  ["Green", /\b(green|olive|sage|forest|emerald|mint|khaki)\b/], ["Red", /\b(red|crimson|scarlet|burgundy|maroon|wine)\b/], ["Pink", /\b(pink|rose|blush|coral|fuchsia|magenta)\b/],
  ["Purple", /\b(purple|violet|lavender|lilac|plum)\b/], ["Orange", /\b(orange|rust|terracotta|apricot)\b/], ["Yellow", /\b(yellow|mustard|lemon)\b/],
  ["Brown", /\b(brown|tan|beige|camel|chocolate|walnut|oak|sand|taupe)\b/], ["Multicolor", /\b(multi[- ]?colou?r(?:ed)?|rainbow|floral|striped|plaid)\b/]
];
const THEMES = [
  [/winter|cold|snow/, /\b(coats?|jackets?|parkas?|puffer|boots?|sweaters?|hoodies?|beanies?|scar(?:f|ves)|gloves?|fleece|wool|thermal|snow|heater|blankets?)\b/],
  [/summer|beach|hot|warm weather/, /\b(shorts|sandals?|slides|swim\w*|bikinis?|sunglasses|tees?|t-?shirts?|tank|linen|dress(?:es)?|beach|sunscreen|cooler)\b/],
  [/gym|work ?out|fitness|sport|exercise|running/, /\b(gym|running|run|training|trail|yoga|dumbbells?|leggings|joggers|sports?|athletic|protein|fitness|bikes?)\b/],
  [/school|college|dorm|study|class/, /\b(backpacks?|laptops?|notebooks?|calculators?|pens?|desks?|lamps?|headphones?|tablets?|books?)\b/],
  [/office|work|formal|professional/, /\b(blazers?|suits?|dress shirts?|oxfords?|loafers?|briefcases?|desks?|monitors?|keyboards?|office|chinos?|ties?)\b/],
  [/travel|trip|vacation/, /\b(luggage|suitcases?|carry[- ]?ons?|duffels?|backpacks?|weekender|travel|adapters?|passport)\b/],
  [/kitchen|cooking|baking/, /\b(pans?|pots?|skillets?|knives|knife|kettles?|coffee|espresso|blenders?|mixers?|mugs?|plates?|cookware|toasters?|air fryers?)\b/],
  [/bedroom|sleep/, /\b(beds?|mattress(?:es)?|pillows?|duvets?|sheets|blankets?|nightstands?|lamps?)\b/],
  [/home|house|apartment|furniture|decor/, /\b(chairs?|tables?|lamps?|rugs?|sofas?|couch|shel(?:f|ves)|vases?|mirrors?|beds?|kettles?|candles?|desks?)\b/],
  [/outdoor|camping|hiking/, /\b(tents?|camping|hiking|trail|sleeping bags?|headlamps?|coolers?|backpacks?|boots?)\b/],
  [/tech|electronic|gadget/, /\b(laptops?|phones?|headphones?|earbuds|speakers?|monitors?|keyboards?|tablets?|cameras?|chargers?|tvs?|consoles?)\b/],
  [/cloth|wear|outfit|fashion/, /\b(shirts?|tees?|jackets?|coats?|jeans|pants|dress(?:es)?|skirts?|hoodies?|sweaters?|shorts|shoes?|sneakers?|boots?|socks?)\b/]
];

const dropOf = (item) => {
  const change = changeOf(item);
  return change.direction === "down" ? change.percent : change.direction === "up" ? -change.percent : 0;
};

export const ORDERS = {
  manual: (a, b) => a.order - b.order,
  newest: (a, b) => b.addedAt - a.addedAt,
  oldest: (a, b) => a.addedAt - b.addedAt,
  low: (a, b) => (a.price || Infinity) - (b.price || Infinity) || 0,
  high: (a, b) => (b.price || 0) - (a.price || 0),
  drop: (a, b) => dropOf(b) - dropOf(a),
  name: (a, b) => a.title.localeCompare(b.title)
};

const ORDER_WORDS = [
  ["low", /\b(cheap(?:est)?|lowest(?: price)?|least expensive)(?: ones?| items?)? first\b|\b(?:price )?low(?:est)? to high(?:est)?\b|\bfrom cheap(?:est)? to (?:most )?expensive\b/, "cheapest first"],
  ["high", /\b(most expensive|priciest|highest(?: price)?|expensive)(?: ones?| items?)? first\b|\b(?:price )?high(?:est)? to low(?:est)?\b|\bfrom (?:most )?expensive to cheap(?:est)?\b/, "most expensive first"],
  ["newest", /\b(newest|latest|most recent|recent(?:ly added)?)(?: ones?| items?)?(?: first)?\b/, "newest first"],
  ["oldest", /\b(oldest)(?: ones?| items?)?(?: first)?\b/, "oldest first"],
  ["drop", /\b(biggest|largest|best) (?:price )?(?:drops?|discounts?|deals?)(?: first)?\b/, "biggest price drop first"],
  ["name", /\b(alphabetical(?:ly)?|a (?:to|-) z|a-z|by name)\b/, "A to Z"]
];

const SUBJECTS = [
  ["store", /\b(stores?|shops?|websites?|sites?|retailers?)\b/, "store"],
  ["brand", /\b(brands?|makers?|designers?)\b/, "brand"],
  ["color", /\b(colou?rs?)\b/, "color"],
  ["type", /\b(types?|categor(?:y|ies)|kinds?)\b/, "type"],
  ["change", /\b(on sale|cheaper|price (?:changes?|drops?)|dropped|went (?:up|down))\b/, "price change"],
  ["bought", /\b(bought|purchased|still need|left to buy)\b/, "what you bought"],
  ["month", /\b(months?|dates?|when i (?:added|saved))\b/, "month added"]
];

function niceBounds(items, count) {
  const prices = items.map((item) => item.price).filter((price) => price > 0).sort((a, b) => a - b);
  if (prices.length < 2) return [];
  const bounds = Array.from({ length: count }, (_, index) => {
    const raw = prices[Math.min(prices.length - 1, Math.round(((index + 1) * prices.length) / (count + 1)))];
    const step = raw < 50 ? 5 : raw < 200 ? 25 : raw < 1000 ? 50 : 500;
    return Math.max(step, Math.round(raw / step) * step);
  });
  return [...new Set(bounds)];
}

function splitNames(text) {
  const clean = text
    .replace(/^\s*(?:please\s+)?(?:sort|group|split|organi[sz]e|arrange|divide|separate|put)\b/i, "")
    .replace(/^\s*(?:it|them|everything|all|my (?:items|stuff|things))\b/gi, "")
    .replace(/^.*?\b(?:into|in to|between|folders? (?:for|called|named))\b/i, "")
    .replace(/^\s*(?:by|for|in)\b/i, "")
    .replace(/\bfolders?\b/gi, "");
  return [...new Set(clean.split(/\s*(?:,|;|\/|\n|\bvs\.?\b|\bversus\b|\band\b|\bor\b|&)\s*/i).map((name) => name.replace(/[."']/g, "").replace(/\s+/g, " ").trim().replace(/\s+(?:in|into|to|for|by|together|separately)$/i, "")).filter((name) => name && !/^(?:everything|anything|all) else$|^(?:the )?(?:rest|others?)$/i.test(name)))]
    .filter((name) => name.split(" ").length <= 4 && name.length <= 30)
    .slice(0, 10)
    .map((name) => name[0].toUpperCase() + name.slice(1));
}

export function readRequest(text, items) {
  let rest = String(text).toLowerCase().replace(/\s+/g, " ").trim();
  let order = null;
  let orderText = "";
  if (/\bcheap\w*\b.*\b(and|vs|versus|or|from)\b.*\b(expensive|pricey|pricy)\b/.test(rest) && !/first/.test(rest)) {
    const bounds = niceBounds(items, 1);
    if (bounds.length) return { plan: { by: "price", bounds, order }, summary: "price" };
  }
  for (const [name, pattern, words] of ORDER_WORDS) {
    if (!pattern.test(rest)) continue;
    order = name;
    orderText = words;
    rest = rest.replace(pattern, " ");
    break;
  }
  const finish = (plan, subject) => ({ plan: { ...plan, order }, summary: [subject, orderText].filter(Boolean).join(", ") });
  const numbers = [...rest.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/g)].map(([, digits, thousand]) => Number(digits.replace(/,/g, "")) * (thousand ? 1000 : 1)).filter((value) => value > 0);
  if (numbers.length && /[$£€¥₹]|\b(under|over|below|above|less|more|between|price|cost|up to|dollars?|bucks?)\b/.test(rest)) return finish({ by: "price", bounds: [...new Set(numbers)].sort((a, b) => a - b).slice(0, 8) }, "price");
  for (const [by, pattern, subject] of SUBJECTS) if (pattern.test(rest)) return finish({ by }, subject);
  if (/\b(price|cost|budget)\b/.test(rest)) {
    const bounds = niceBounds(items, 2);
    if (bounds.length) return finish({ by: "price", bounds }, "price");
  }
  const names = splitNames(rest);
  const found = names.some((name) => items.some((item) => wordMatch(item, [name])));
  if (names.length && found) return { ...finish({ by: "words", names }, names.join(", ")), loose: true };
  if (order) return finish({ by: "none" }, "");
  return { plan: null, summary: "", loose: true };
}

function wordMatch(item, names) {
  const kind = kindOf(item);
  const text = `${item.title} ${item.brand || ""} ${item.siteName || ""} ${item.note || ""} ${kind?.label || ""} ${kind?.group || ""}`.toLowerCase();
  const direct = names.find((name) => name.toLowerCase().split(" ").some((word) => {
    if (COMMON.has(word)) return false;
    const stem = word.replace(/(?<=ch|sh|x|ss|z)es$|(?<!s)s$/, "");
    return stem.length > 2 && new RegExp(`\\b${stem.replace(/[^\p{L}\p{N}]/gu, "")}`, "iu").test(text);
  }));
  if (direct) return direct;
  return names.find((name) => THEMES.some(([theme, pattern]) => theme.test(name.toLowerCase()) && pattern.test(text))) || null;
}

function priceName(price, bounds, currency) {
  if (!(price > 0)) return "No price yet";
  const index = bounds.findIndex((bound) => price < bound);
  if (index === 0) return `Under ${formatPrice(bounds[0], currency)}`;
  if (index < 0) return `${formatPrice(bounds.at(-1), currency)} and up`;
  return `${formatPrice(bounds[index - 1], currency)} to ${formatPrice(bounds[index], currency)}`;
}

const COMMON = new Set("stuff things thing items gear for the and with my our their other rest everything anything nice good".split(" "));
const LEFTOVER = new Set(["Everything else", "No color listed", "No brand listed", "No price yet"]);

function commonest(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function nameFor(item, plan, currency) {
  if (plan.by === "store") return hostOf(item.url).replace(/^(m|shop|store|us|uk|en)\.(?=[^.]+\.[^.]+)/, "");
  if (plan.by === "brand") return item.brand?.trim() || "No brand listed";
  if (plan.by === "type") return kindOf(item)?.group || "Everything else";
  if (plan.by === "color") return HUES.find(([, pattern]) => pattern.test(`${item.title} ${item.note || ""}`.toLowerCase()))?.[0] || "No color listed";
  if (plan.by === "price") return priceName(item.price, plan.bounds, currency);
  if (plan.by === "bought") return item.bought ? "Bought" : "Still to buy";
  if (plan.by === "change") return { down: "Cheaper now", up: "Went up" }[changeOf(item).direction] || "Same price";
  if (plan.by === "month") return new Date(item.addedAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  if (plan.by === "words") return wordMatch(item, plan.names) || "Everything else";
  if (plan.by === "ai") return plan.names.find((name) => name === plan.picks[item.id]) || "Everything else";
  return "Everything";
}

function fixedOrder(plan, currency) {
  if (plan.by === "price") return [...plan.bounds.map((bound) => priceName(bound - 0.001, plan.bounds, currency)), priceName(plan.bounds.at(-1), plan.bounds, currency)];
  if (plan.by === "bought") return ["Still to buy", "Bought"];
  if (plan.by === "change") return ["Cheaper now", "Same price", "Went up"];
  if (plan.by === "words" || plan.by === "ai") return plan.names;
  return null;
}

export function planFor(settings, mode = settings.arrange) {
  if (mode === "store" || mode === "type") return { by: mode, order: null };
  if (mode === "custom") return settings.custom?.plan || null;
  return null;
}

export function autoGroups(db, mode = db.settings.arrange) {
  const plan = planFor(db.settings, mode);
  if (!plan) return [];
  const items = Object.values(db.items).sort(ORDERS[plan.order || "newest"]);
  const currency = commonest(items.map((item) => item.currency).filter(Boolean));
  const groups = new Map();
  for (const item of items) {
    const key = nameFor(item, plan, currency);
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  const fixed = fixedOrder(plan, currency);
  const rank = (key) => (LEFTOVER.has(key) ? 1000 : fixed ? fixed.indexOf(key) : 0);
  return [...groups]
    .sort(([a, inA], [b, inB]) => rank(a) - rank(b) || (plan.by === "month" ? inB[0].addedAt - inA[0].addedAt : inB.length - inA.length || a.localeCompare(b)))
    .map(([key, found], index) => ({
      key,
      name: plan.by === "store" ? commonest(found.map((item) => item.siteName).filter(Boolean)) || key : key,
      color: COLORS[index % COLORS.length],
      items: found
    }));
}
