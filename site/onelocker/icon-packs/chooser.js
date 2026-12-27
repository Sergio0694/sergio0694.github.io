// The chooser page: opens an existing pack, by picker or drop, and sends it to the editor.
// The other two cards are plain links.

import { handOff, readPack } from "./pack.js";
import { PackError } from "./rules.js";
import { acceptDrop, blockStrayDrops, notice } from "./ui.js";

/** Shorthand for looking up an element by ID. */
const $ = id => document.getElementById(id);

/** Reads a pack and moves to the editor with it, or shows why it could not be opened. */
async function openPack(file) {
  $("chooser-notices").replaceChildren();

  // Nothing to do if the picker was dismissed or the drop held no file.
  if (!file) {
    return;
  }

  try {
    await handOff(await readPack(file));
    location.assign("editor/");
  } catch (e) {
    const reason = e instanceof PackError ? e.message : "Your browser could not store it for the editor.";
    $("chooser-notices").replaceChildren(notice("error", `${file.name} could not be opened. ${reason}`));

    // Still surface unexpected failures in the console.
    if (!(e instanceof PackError)) {
      throw e;
    }
  }
}

// The card opens the hidden file input.
$("choose-edit").addEventListener("click", () => $("pack-input").click());

$("pack-input").addEventListener("change", async event => {
  await openPack(event.target.files[0]);

  // Cleared so that picking the same file again still raises a change event.
  event.target.value = "";
});

blockStrayDrops();
acceptDrop($("choose-edit"), $("choose-edit"), files => openPack(files[0]));
