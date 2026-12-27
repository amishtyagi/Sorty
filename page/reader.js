(() => {
  if (globalThis.SortyReader) return;

  const ISO = "USD|EUR|GBP|CAD|AUD|NZD|JPY|CNY|INR|KRW|SEK|NOK|DKK|PLN|CHF|BRL|MXN|SGD|HKD|TWD|TRY|ILS|CZK|HUF|RON|THB|PHP|IDR|MYR|VND|AED|SAR|ZAR|RUB|UAH";
  const SIGNS = [
    [/^US\s?\$$/i, "USD"], [/^CA?\s?\$$/i, "CAD"], [/^AU?\s?\$$/i, "AUD"], [/^NZ\s?\$$/i, "NZD"],
    [/^HK\s?\$$/i, "HKD"], [/^S\$$/, "SGD"], [/^R\$$/, "BRL"], [/^MX\s?\$$/i, "MXN"], [/^NT\s?\$$/i, "TWD"],
    [/^£$/, "GBP"], [/^€$/, "EUR"], [/^₹$/, "INR"], [/^₩$/, "KRW"], [/^₺$/, "TRY"], [/^₽$/, "RUB"],
    [/^₪$/, "ILS"], [/^₫$/, "VND"], [/^฿$/, "THB"], [/^₱$/, "PHP"], [/^₴$/, "UAH"], [/^zł$/i, "PLN"], [/^Kč$/i, "CZK"]
  ];
  const DOLLAR_BY_TLD = { ca: "CAD", au: "AUD", nz: "NZD", sg: "SGD", hk: "HKD", mx: "MXN", tw: "TWD" };
  const KRONA_BY_TLD = { no: "NOK", dk: "DKK" };
  const NUMBER = "(?:\\d{1,3}(?:,\\d{2})+,\\d{3}(?:\\.\\d{1,2})?|\\d{1,3}(?:[\\s.,'\u2019\u00a0\u202f]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d{1,2})?(?!\\d))";
  const SIGN = `(?:US\\s?\\$|CA?\\s?\\$|AU?\\s?\\$|NZ\\s?\\$|HK\\s?\\$|NT\\s?\\$|MX\\s?\\$|S\\$|R\\$|\\$|£|€|¥|￥|₹|₩|₺|₽|₪|₫|฿|₱|₴|zł|Kč|kr\\.?|\\b(?:${ISO})\\b)`;
  const SIGN_FIRST = new RegExp(`(${SIGN})\\s*(${NUMBER})`, "i");
  const SIGN_LAST = new RegExp(`(${NUMBER})\\s*(${SIGN})`, "i");
  const BARE = new RegExp(NUMBER);

  const SITE_PRICES = [
    [/(^|\.)amazon\./, ["#corePrice_feature_div .a-offscreen", "#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen", "#corePriceDisplay_desktop_feature_div .a-offscreen", "#apex_desktop .a-offscreen", "#price_inside_buybox", "#priceblock_ourprice"]],
    [/(^|\.)ebay\./, [".x-price-primary", "#prcIsum"]],
    [/(^|\.)etsy\.com$/, ["[data-buy-box-region='price'] p", "[data-selector='price-only'] p"]],
    [/(^|\.)target\.com$/, ["[data-test='product-price']"]],
    [/(^|\.)bestbuy\.com$/, ["[data-testid='customer-price'] span", ".priceView-customer-price span"]],
    [/(^|\.)walmart\.com$/, ["[itemprop='price']", "[data-testid='price-wrap'] span"]]
  ];
  const PRICE_PARTS = "[class*='price' i],[id*='price' i],[data-test*='price' i],[data-testid*='price' i],[data-qa*='price' i]";
  const NOT_THE_PRICE = /(^|[-_\s])(was|old|list|strike|striked|strikethrough|compare|original|msrp|rrp|before|saving|savings|save|unit|shipping|installment|monthly|afterpay|klarna|crossed)([-_\s]|$)/i;

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }

  function toNumber(raw) {
    let text = String(raw).replace(/[\s'\u2019\u00a0\u202f]/g, "");
    const dot = text.lastIndexOf(".");
    const comma = text.lastIndexOf(",");
    if (dot >= 0 && comma >= 0) {
      text = dot > comma ? text.replace(/,/g, "") : text.replace(/\./g, "").replace(",", ".");
      return Number(text);
    }
    const mark = dot >= 0 ? "." : ",";
    const parts = text.split(mark);
    if (parts.length === 1) return Number(text);
    if (parts.length > 2) return Number(parts.join(""));
    if (parts[1].length === 3 && parts[0] !== "0") return Number(parts.join(""));
    return Number(parts.join("."));
  }

  function currencyOf(sign, url) {
    const clean = String(sign || "").trim();
    if (!clean) return null;
    const tld = hostOf(url).split(".").pop();
    if (new RegExp(`^(?:${ISO})$`, "i").test(clean)) return clean.toUpperCase();
    if (clean === "$") return DOLLAR_BY_TLD[tld] || "USD";
    if (clean === "¥" || clean === "￥") return tld === "cn" ? "CNY" : "JPY";
    if (/^kr\.?$/i.test(clean)) return KRONA_BY_TLD[tld] || "SEK";
    const hit = SIGNS.find(([pattern]) => pattern.test(clean));
    return hit ? hit[1] : null;
  }

  function parsePrice(text, url, needsSign = true) {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!clean) return null;
    const first = SIGN_FIRST.exec(clean);
    const last = SIGN_LAST.exec(clean);
    let sign = null;
    let digits = null;
    if (first && (!last || first.index <= last.index)) [, sign, digits] = first;
    else if (last) [, digits, sign] = last;
    else if (!needsSign) digits = BARE.exec(clean)?.[0];
    if (!digits) return null;
    const amount = toNumber(digits);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return { amount, currency: currencyOf(sign, url) };
  }

  function structuredPrice(value, currency, url) {
    if (value === null || value === undefined || value === "") return null;
    const text = String(value).trim();
    const parsed = /^\d+(\.\d+)?$/.test(text) ? { amount: Number(text), currency: null } : parsePrice(text, url, false);
    if (!parsed || !(parsed.amount > 0)) return null;
    return { amount: parsed.amount, currency: currencyOf(currency, url) || parsed.currency };
  }

  function absolute(value, url) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const full = new URL(value.trim(), url);
      return /^https?:$/.test(full.protocol) ? full.href : null;
    } catch {
      return null;
    }
  }

  function listOf(value) {
    if (value === null || value === undefined) return [];
    return Array.isArray(value) ? value : [value];
  }

  function typesOf(node) {
    return listOf(node["@type"]).map((type) => String(type).split("/").pop());
  }

  function collectNodes(value, found, depth) {
    if (!value || typeof value !== "object" || depth > 6) return;
    if (Array.isArray(value)) {
      for (const curr of value) collectNodes(curr, found, depth + 1);
      return;
    }
    const isProduct = typesOf(value).some((type) => /^(Product|ProductGroup|ProductModel|IndividualProduct|SomeProducts)$/.test(type));
    if (isProduct) {
      found.push(value);
      return;
    }
    for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) collectNodes(value[key], found, depth + 1);
  }

  function imagesOf(value, url) {
    return listOf(value)
      .map((curr) => absolute(typeof curr === "string" ? curr : curr?.contentUrl || curr?.url || curr?.["@id"], url))
      .filter(Boolean);
  }

  function offerPrice(offer, url) {
    const direct = structuredPrice(offer.price ?? offer.lowPrice, offer.priceCurrency, url);
    if (direct) return direct;
    const specs = listOf(offer.priceSpecification).filter((spec) => !/List|Strike|MSRP|SRP/i.test(String(spec?.priceType || "")));
    for (const curr of specs) {
      const price = structuredPrice(curr?.price ?? curr?.minPrice, curr?.priceCurrency || offer.priceCurrency, url);
      if (price) return price;
    }
    return null;
  }

  function matchesVariant(entry, url) {
    let params;
    try { params = new URL(url).searchParams; } catch { return false; }
    for (const name of ["variant", "sku", "skuId", "pid", "variantId"]) {
      const wanted = params.get(name);
      if (!wanted) continue;
      const text = [entry.url, entry.sku, entry["@id"], entry.productID].filter(Boolean).join(" ");
      if (text.includes(wanted)) return true;
    }
    return false;
  }

  function readJsonLd(doc, url) {
    const products = [];
    for (const script of doc.querySelectorAll("script[type='application/ld+json']")) {
      const text = script.textContent.replace(/^\s*(?:\/\/)?\s*<!\[CDATA\[|(?:\/\/)?\s*\]\]>\s*$/g, "").replace(/[\u0000-\u001f]+/g, " ");
      try { collectNodes(JSON.parse(text), products, 0); } catch { continue; }
    }
    if (!products.length) return null;
    const heading = (doc.querySelector("h1")?.textContent || doc.querySelector("meta[property='og:title']")?.content || doc.title || "").toLowerCase();
    const path = (() => { try { return new URL(url).pathname; } catch { return ""; } })();
    const named = products.find((curr) => curr.name && heading.includes(String(curr.name).toLowerCase().trim()));
    const linked = products.find((curr) => typeof curr.url === "string" && path.length > 1 && curr.url.includes(path));
    if (!named && !linked && products.length > 3) return null;
    const product = named || linked || products[0];
    const variants = listOf(product.hasVariant).filter((curr) => curr && typeof curr === "object");
    const variant = variants.find((curr) => matchesVariant(curr, url) || listOf(curr.offers).some((offer) => offer && matchesVariant(offer, url)));
    const source = variant || product;
    let offers = [...listOf(source.offers), ...(variant ? [] : variants.flatMap((curr) => listOf(curr.offers)))].filter((curr) => curr && typeof curr === "object");
    offers = offers.flatMap((offer) => (offerPrice(offer, url) ? [offer] : listOf(offer.offers))).filter(Boolean);
    const chosen = offers.find((offer) => matchesVariant(offer, url)) || offers[0];
    const stock = /OutOfStock|SoldOut|Discontinued/i.test(String(chosen?.availability || "")) ? "out" : chosen?.availability ? "in" : null;
    return {
      title: [source.name, product.name].find((name) => typeof name === "string") || null,
      brand: typeof product.brand === "string" ? product.brand : typeof product.brand?.name === "string" ? product.brand.name : null,
      images: [...imagesOf(source.image, url), ...imagesOf(product.image, url)],
      price: chosen ? offerPrice(chosen, url) : null,
      stock
    };
  }

  function meta(doc, names) {
    for (const name of names) {
      const value = doc.querySelector(`meta[property='${name}'],meta[name='${name}']`)?.getAttribute("content");
      if (value?.trim()) return value.trim();
    }
    return null;
  }

  function readMeta(doc, url) {
    const currency = meta(doc, ["product:sale_price:currency", "product:price:currency", "og:price:currency"]);
    return structuredPrice(meta(doc, ["product:sale_price:amount", "product:price:amount", "og:price:amount"]), currency, url);
  }

  function readMicro(doc, url) {
    const node = doc.querySelector("[itemprop='price'],[itemprop='lowPrice']");
    if (!node) return null;
    const scope = node.closest("[itemscope]") || doc;
    const currency = scope.querySelector("[itemprop='priceCurrency']");
    const code = currency?.getAttribute("content") || currency?.textContent;
    const content = node.getAttribute("content");
    return content ? structuredPrice(content, code, url) : structuredPrice(node.textContent, code, url);
  }

  function readSite(doc, url) {
    const host = hostOf(url);
    const rule = SITE_PRICES.find(([pattern]) => pattern.test(host));
    if (!rule) return null;
    for (const selector of rule[1]) {
      const price = parsePrice(doc.querySelector(selector)?.textContent, url);
      if (price) return price;
    }
    return null;
  }

  function pathTo(node) {
    const parts = [];
    let curr = node;
    while (curr && curr.nodeType === 1 && curr.tagName !== "HTML") {
      if (curr.id && /^[A-Za-z][\w-]*$/.test(curr.id) && !/\d{4,}/.test(curr.id)) {
        parts.unshift(`#${curr.id}`);
        break;
      }
      const tag = curr.tagName.toLowerCase();
      const twins = curr.parentElement ? [...curr.parentElement.children].filter((other) => other.tagName === curr.tagName) : [];
      parts.unshift(twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(curr) + 1})` : tag);
      curr = curr.parentElement;
    }
    return parts.join(" > ");
  }

  function looksCrossedOut(node, live) {
    let curr = node;
    for (let depth = 0; curr && depth < 4; depth += 1) {
      if (/^(S|DEL|STRIKE)$/.test(curr.tagName)) return true;
      if (NOT_THE_PRICE.test(`${curr.getAttribute("class") || ""} ${curr.id || ""}`)) return true;
      if (live && getComputedStyle(curr).textDecorationLine.includes("line-through")) return true;
      curr = curr.parentElement;
    }
    return false;
  }

  function readGuess(doc, url, live, selector) {
    if (selector) {
      let node = null;
      try { node = doc.querySelector(selector); } catch { node = null; }
      const price = node && node.textContent.length < 60 ? parsePrice(node.textContent, url) : null;
      if (price) return { ...price, selector };
    }
    if (!live) return null;
    const headingTop = doc.querySelector("h1")?.getBoundingClientRect().top ?? 200;
    let best = null;
    for (const node of doc.querySelectorAll(PRICE_PARTS)) {
      const text = node.textContent.trim();
      if (!text || text.length > 40) continue;
      const price = parsePrice(text, url);
      if (!price || looksCrossedOut(node, true)) continue;
      const box = node.getBoundingClientRect();
      if (box.width < 4 || box.height < 4) continue;
      const score = parseFloat(getComputedStyle(node).fontSize) * 4 - Math.abs(box.top - headingTop) / 12;
      if (!best || score > best.score) best = { ...price, node, score };
    }
    if (!best) return null;
    return { amount: best.amount, currency: best.currency, selector: pathTo(best.node) };
  }

  function tidyTitle(title, siteName) {
    const clean = String(title || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    const pieces = clean.split(/\s+[|\u2013\u2014]\s+|\s+-\s+(?=[^-]*$)/);
    if (pieces.length < 2) return clean.slice(0, 220);
    const brand = String(siteName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const kept = pieces.filter((piece) => {
      const plain = piece.toLowerCase().replace(/[^a-z0-9]/g, "");
      return !brand || !plain || !(plain.includes(brand) || brand.includes(plain));
    });
    return (kept.length ? kept.join(" - ") : clean).slice(0, 220);
  }

  function siteNameOf(doc, url) {
    const named = meta(doc, ["og:site_name", "application-name"]);
    if (named && named.length <= 32) return named;
    const labels = hostOf(url).split(".");
    const main = labels.length > 2 && labels[labels.length - 2].length <= 3 ? labels[labels.length - 3] : labels[labels.length - 2] || labels[0];
    return main ? main[0].toUpperCase() + main.slice(1) : "";
  }

  function pageImages(doc, url, live) {
    const main = doc.querySelector("#landingImage,#imgBlkFront,[itemprop='image']");
    const found = [
      main?.getAttribute("data-old-hires") || main?.getAttribute("content") || main?.getAttribute("src"),
      meta(doc, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"])
    ];
    if (live) {
      const large = [...doc.images]
        .map((img) => ({ src: img.currentSrc || img.src, area: Math.min(img.naturalWidth, 1200) * Math.min(img.naturalHeight, 1200), box: img.getBoundingClientRect() }))
        .filter((img) => img.area > 40000 && img.box.width > 90 && img.box.top < 1600)
        .sort((a, b) => b.area - a.area);
      found.push(...large.slice(0, 10).map((img) => img.src));
    }
    return found.map((curr) => absolute(curr, url)).filter(Boolean);
  }

  function read(options = {}) {
    const live = !options.html;
    const doc = live ? document : new DOMParser().parseFromString(options.html, "text/html");
    const url = options.url || location.href;
    const data = readJsonLd(doc, url);
    const guess = readGuess(doc, url, live, options.selector);
    const candidates = {
      site: readSite(doc, url),
      jsonld: data?.price || null,
      meta: readMeta(doc, url),
      micro: readMicro(doc, url),
      guess: guess ? { amount: guess.amount, currency: guess.currency } : null
    };
    const source = Object.keys(candidates).find((key) => candidates[key]) || null;
    const siteName = siteNameOf(doc, url);
    const images = [...new Set([...(data?.images || []), ...pageImages(doc, url, live)])].slice(0, 12);
    const rawTitle = data?.title || meta(doc, ["og:title", "twitter:title"]) || doc.querySelector("h1")?.textContent || doc.title;
    return {
      url,
      title: tidyTitle(rawTitle, siteName) || hostOf(url),
      brand: data?.brand || null,
      siteName,
      image: images[0] || null,
      images,
      price: source ? candidates[source].amount : null,
      currency: source ? candidates[source].currency : null,
      source,
      selector: guess?.selector || null,
      candidates,
      stock: data?.stock || null,
      isProduct: Boolean(data || source)
    };
  }

  function readLink(href) {
    const anchors = [...document.querySelectorAll("a[href]")].filter((curr) => curr.href === href);
    if (!anchors.length) return null;
    let image = anchors.map((curr) => curr.querySelector("img")).find(Boolean) || null;
    let box = anchors[0];
    for (let depth = 0; !image && box && depth < 5; depth += 1) {
      box = box.parentElement;
      image = box?.querySelector("img") || null;
    }
    const names = anchors
      .flatMap((curr) => [curr.getAttribute("aria-label"), curr.getAttribute("title"), curr.innerText, curr.querySelector("img")?.alt])
      .map((name) => String(name || "").split("\n")[0].trim())
      .filter((name) => name.length > 3);
    const title = names.sort((a, b) => b.length - a.length)[0] || image?.alt || "";
    const src = absolute(image?.currentSrc || image?.src, location.href);
    return { url: href, title: title.slice(0, 220), image: src, images: src ? [src] : [] };
  }

  globalThis.SortyReader = { read, readLink, parsePrice, hostOf };
})();
