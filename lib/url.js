const TRACKERS = /^(utm_.*|mc_.*|pf_rd_.*|pd_rd_.*|_ga|_gl|_hs.*|gclid|gbraid|wbraid|fbclid|msclkid|ttclid|dclid|yclid|igshid|srsltid|ref|ref_|referrer|affid|aff_.*|clickid|irclickid|irgwc|cmpid|cm_mmc|scid|epik|trk|trkid|_trkparms|_trksid|_branch_match_id|_pos|_sid|_ss|_psq)$/i;
const STABLE_PATHS = [
  [/(^|\.)ebay\./, ["var"]],
  [/(^|\.)etsy\.com$/, ["variation0", "variation1"]],
  [/(^|\.)walmart\.com$/, []],
  [/(^|\.)aliexpress\./, []],
  [/(^|\.)target\.com$/, ["preselect"]]
];

export function isWebUrl(value) {
  try { return /^https?:$/.test(new URL(value).protocol); } catch { return false; }
}

export function hostOf(value) {
  try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return ""; }
}

export function originPattern(value) {
  try { return `https://${new URL(value).hostname}/*`; } catch { return null; }
}

export function cleanUrl(value) {
  const url = new URL(value);
  if (!/^#[/!]/.test(url.hash)) url.hash = "";
  const asin = /(^|\.)amazon\./.test(url.hostname) && /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i.exec(url.pathname);
  if (asin) return `${url.origin}/dp/${asin[1].toUpperCase()}`;
  const rule = STABLE_PATHS.find(([pattern]) => pattern.test(url.hostname));
  for (const name of [...url.searchParams.keys()]) {
    if (rule ? !rule[1].includes(name) : TRACKERS.test(name)) url.searchParams.delete(name);
  }
  return url.href;
}

export function keyOf(value) {
  const url = new URL(cleanUrl(value));
  url.searchParams.sort();
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.hostname.replace(/^www\./, "")}${path}${url.search}${url.hash}`;
}

export function titleFromUrl(value) {
  const parts = new URL(value).pathname.split("/").map((part) => { try { return decodeURIComponent(part); } catch { return part; } });
  const slug = parts.filter((part) => /[a-z]{3}/i.test(part) && /[-_+ ]/.test(part)).sort((a, b) => b.length - a.length)[0];
  if (!slug) return hostOf(value);
  const words = slug.replace(/\.\w{2,5}$/, "").split(/[-_+ ]+/).filter((word) => word && !/^\d{5,}$/.test(word)).join(" ");
  return words ? words[0].toUpperCase() + words.slice(1) : hostOf(value);
}
