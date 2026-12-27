import { applySmartName } from "../../lib/actions.js";
import { modelStatus, smartName } from "../../lib/naming.js";
import { itemsOf, refresh, repaint, state } from "../state.js";
import { undoToast } from "./toast.js";

async function improveName(folder) {
  if (!state.db.settings.smartNames || (await modelStatus()) !== "available") return;
  state.naming.add(folder.id);
  repaint();
  const name = await smartName(itemsOf(folder.id));
  state.naming.delete(folder.id);
  if (name && name !== folder.name) await applySmartName(folder.id, folder.name, name);
  await refresh();
}

export async function announceGroup({ result: folder, undo }) {
  if (!folder) return;
  state.born = folder.id;
  await refresh();
  undoToast(`Made a folder called ${folder.name}`, undo, [["Rename", async () => {
    const { folderDialog } = await import("./dialogs.js");
    folderDialog(state.db.folders[folder.id]);
  }]]);
  setTimeout(() => { state.born = null; }, 600);
  await improveName(folder);
}
