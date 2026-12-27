const FALLBACK = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function formatPrice(amount, currency) {
  if (amount === null || amount === undefined) return "";
  if (!currency) return FALLBACK.format(amount);
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" }).format(amount);
  } catch {
    return `${FALLBACK.format(amount)} ${currency}`;
  }
}

export function changeOf(item) {
  if (!(item.price > 0) || !(item.basePrice > 0)) return { direction: "none", amount: 0, percent: 0 };
  const amount = item.price - item.basePrice;
  if (Math.abs(amount) < 0.005) return { direction: "same", amount: 0, percent: 0 };
  return { direction: amount < 0 ? "down" : "up", amount: Math.abs(amount), percent: Math.abs(amount / item.basePrice) * 100 };
}

export function percentText(percent) {
  if (percent < 1) return "under 1%";
  return `${Math.round(percent)}%`;
}

export function totalsOf(items) {
  const totals = new Map();
  for (const item of items) {
    if (!(item.price > 0)) continue;
    const key = item.currency || "";
    totals.set(key, (totals.get(key) || 0) + item.price);
  }
  return [...totals].map(([currency, amount]) => formatPrice(amount, currency)).join(" + ");
}

function chooseReading(item, reading) {
  const candidates = reading.candidates || {};
  if (item.source && candidates[item.source]) return { ...candidates[item.source], source: item.source };
  if (item.source === "guess" && item.price) return null;
  const source = Object.keys(candidates).find((key) => candidates[key]);
  return source ? { ...candidates[source], source } : null;
}

function isWild(prev, next) {
  const ratio = next / prev;
  return ratio < 0.35 || ratio > 3;
}

export function applyReading(item, reading, now = Date.now()) {
  item.checkedAt = now;
  if (reading.stock) item.stock = reading.stock;
  if (item.tracking === false) return null;
  const found = chooseReading(item, reading);
  if (!found) {
    item.status = "unread";
    return null;
  }
  if (!item.price) {
    Object.assign(item, { price: found.amount, basePrice: found.amount, lowest: found.amount, currency: found.currency, source: found.source, selector: reading.selector || item.selector, baseAt: now, status: "ok", history: [{ t: now, p: found.amount }] });
    return null;
  }
  if (item.currency && found.currency && item.currency !== found.currency) {
    item.status = "currency";
    return null;
  }
  const prev = item.price;
  const next = found.amount;
  if (isWild(prev, next) && !(item.pending && Math.abs(item.pending - next) / next < 0.01)) {
    item.pending = next;
    item.status = "unsure";
    return null;
  }
  item.pending = null;
  item.status = "ok";
  item.currency ||= found.currency;
  if (Math.abs(prev - next) < 0.005) return null;
  item.price = next;
  item.lowest = Math.min(item.lowest || prev, next);
  item.history = [...(item.history || []), { t: now, p: next }].slice(-120);
  const hitTarget = Boolean(item.target) && next <= item.target && prev > item.target;
  const dropped = next < prev && next < item.basePrice;
  item.unseen = dropped || hitTarget;
  return { id: item.id, prev, next, dropped, hitTarget };
}
