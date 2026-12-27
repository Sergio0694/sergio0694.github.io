// Reading packs, and handing an opened one from the chooser page to the editor page.

import { readZip } from "./zip.js";
import { PackError, checkSvg, limits } from "./rules.js";

/**
 * Reads a .oliconpack file into the values the editor needs.
 * Icons the app would refuse are left out and listed in skipped; a problem with the pack itself throws PackError.
 */
export async function readPack(file) {
  if (file.size > limits.archiveBytes) {
    throw new PackError("It is larger than 16 MB.");
  }

  let entries;
  let manifest;

  try {
    entries = readZip(new Uint8Array(await file.arrayBuffer()), limits.entries);
    const entry = entries.get("manifest.json");

    if (!entry) {
      throw new PackError("It has no manifest.json at its root.");
    }

    manifest = JSON.parse(new TextDecoder().decode(await entry.read(limits.manifestBytes)));
  } catch (e) {
    // Any other failure (not a ZIP, bad JSON) gets one message the user can act on.
    throw e instanceof PackError ? e : new PackError("It is not a readable icon pack.");
  }

  if (manifest?.formatVersion !== 1) {
    throw new PackError("It uses a pack format this editor does not know.");
  }

  const declared = Array.isArray(manifest.icons) ? manifest.icons.slice(0, limits.icons) : [];

  // A hand-written manifest can hold any type, so anything other than a string becomes empty.
  const text = value => typeof value === "string" ? value : "";
  const icons = [];
  const skipped = [];
  let total = 0;

  for (const icon of declared) {
    const id = text(icon?.id);
    const entry = entries.get(`icons/${id}.svg`);

    try {
      if (!entry) {
        throw new PackError("Its SVG file is missing.");
      }

      // Also capped by what is left of the pack's total size budget.
      const content = await entry.read(Math.min(limits.iconBytes, limits.totalBytes - total));
      total += content.length;
      icons.push({ ...checkSvg(content), id, name: text(icon.name), background: text(icon.background) });
    } catch (e) {
      skipped.push(`${id || "An icon"}: ${e instanceof PackError ? e.message : "it could not be read."}`);
    }
  }

  return {
    fileName: file.name,
    title: text(manifest.title),
    version: text(manifest.version),
    author: text(manifest.author),
    description: text(manifest.description),
    id: text(manifest.id),
    previewIcon: text(manifest.previewIcon),
    icons,
    skipped
  };
}

/** Turns an IndexedDB request into a promise. */
function request(operation) {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

/** Opens the database used to pass a pack between pages. IndexedDB can hold the icons' bytes, unlike a URL. */
async function store() {
  const open = indexedDB.open("onelocker-icon-packs", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("handoff");
  const database = await request(open);

  return database.transaction("handoff", "readwrite").objectStore("handoff");
}

/** Saves a pack for the editor page to pick up. */
export async function handOff(pack) {
  const handoff = await store();

  await request(handoff.put(pack, "pack"));
}

/** Returns the handed-off pack, if any, and forgets it, so a later "Create" starts empty. */
export async function takeHandOff() {
  const handoff = await store();
  const pack = await request(handoff.get("pack"));

  if (pack) {
    handoff.delete("pack");
  }

  return pack;
}
