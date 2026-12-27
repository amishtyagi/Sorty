export function parentOf(db, folder) {
  return folder?.parentId && db.folders[folder.parentId] ? folder.parentId : null;
}

export function childrenOf(db, parentId = null) {
  return Object.values(db.folders).filter((folder) => parentOf(db, folder) === parentId).sort((a, b) => a.order - b.order);
}

export function pathTo(db, id) {
  const path = [];
  const seen = new Set();
  let curr = db.folders[id];
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    path.unshift(curr);
    curr = db.folders[parentOf(db, curr)];
  }
  return path;
}

export function insideOf(db, id) {
  const found = new Set([id]);
  const queue = [id];
  while (queue.length) {
    for (const child of childrenOf(db, queue.shift())) {
      if (found.has(child.id)) continue;
      found.add(child.id);
      queue.push(child.id);
    }
  }
  return found;
}

export function treeOrder(db, parentId = null, depth = 0) {
  if (depth > 20) return [];
  return childrenOf(db, parentId).flatMap((folder) => [{ folder, depth }, ...treeOrder(db, folder.id, depth + 1)]);
}

export function pathName(db, id) {
  return pathTo(db, id).map((folder) => folder.name).join(" / ");
}

export function deepItems(db, id) {
  const inside = insideOf(db, id);
  return Object.values(db.items).filter((item) => inside.has(item.folderId)).sort((a, b) => a.order - b.order);
}
