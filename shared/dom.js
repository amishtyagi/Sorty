const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  plus: ["M12 5v14", "M5 12h14"],
  search: ["M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z", "M20 20l-4-4"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  back: ["M15 5l-7 7l7 7"],
  next: ["M9 5l7 7l-7 7"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  refresh: ["M20 11a8 8 0 0 0-14-4.5L4 9", "M4 4v5h5", "M4 13a8 8 0 0 0 14 4.5L20 15", "M20 20v-5h-5"],
  open: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  image: ["M4 5h16v14H4z", "M4 16l5-5l4 4l3-3l4 4", "M15 9h.01"],
  panel: ["M4 5h16v14H4z", "M14 5v14"],
  folder: ["M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"],
  spark: ["M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"],
  drop: ["M12 5v14", "M6 13l6 6l6-6"],
  down: ["M6 9l6 6l6-6"],
  gear: ["M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z", "M19 12l2-1l-2-4l-2.200 .6l-1.800-1L14.500 4h-5L9 6.600l-1.800 1L5 7l-2 4l2 1l-2 1l2 4l2.200-.6l1.800 1L9.500 20h5l.5-2.600l1.800-1L19 17l2-4z"],
  note: ["M5 4h14v11l-5 5H5z", "M14 20v-5h5"],
  check: ["M5 12.500l4.500 4.500L19 7.500"],
  link: ["M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1", "M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1"]
};

export function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name === "class") node.className = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "data") Object.assign(node.dataset, value);
    else if (["value", "checked", "disabled", "selected", "open"].includes(name)) node[name] = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...kids.flat(3).filter((kid) => kid !== null && kid !== undefined && kid !== false));
  return node;
}

export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    if (name === "more") path.setAttribute("stroke-width", "3.4");
    svg.append(path);
  }
  return svg;
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export async function ask(type, payload = {}) {
  const answer = await chrome.runtime.sendMessage({ to: "background", type, ...payload });
  if (!answer) throw new Error("Sorty did not respond. Reload the extension and try again.");
  if (!answer.ok) throw new Error(answer.error);
  return answer.value;
}

export function timeAgo(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 1440), "day");
}

export function applyTheme(theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
