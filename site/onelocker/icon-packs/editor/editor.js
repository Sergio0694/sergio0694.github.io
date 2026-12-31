// The editor page: holds the pack being edited, validates it as you type and saves it as a .oliconpack file.

import { writeZip } from "../zip.js";
import { PackError, checkSvg, guidError, iconIdError, limits, normalizeColor, suggestIconId, suggestIconName, textError, versionError } from "../rules.js";
import { takeHandOff } from "../pack.js";
import { acceptDrop, blockStrayDrops, notice } from "../ui.js";

/** Shorthand for looking up an element by ID. */
const $ = id => document.getElementById(id);

const form = $("pack-form");
const list = $("icon-list");
const template = $("icon-template");
const previewSelect = $("preview-icon");

// Each icon is { bytes, url, warnings, element, name, id, color, hex }, in the order the pack lists them.
const icons = [];

// Whether there are changes that have not been downloaded.
let dirty = false;

// The name of the opened file, which the download reuses.
let fileName = null;

// Fields show their errors once the user has left them, or at once for a pack opened from a file.
let showAll = false;
const touched = new WeakSet();

// Asks the browser to confirm before leaving the page while there are unsaved changes.
window.addEventListener("beforeunload", event => {
  if (dirty) {
    event.preventDefault();
  }
});

/** Shows one notification bar in its slot, or clears the slot when there is no message. */
function setNotice(slot, message, details = [], kind = slot) {
  const container = $(`${slot}-notice`);
  container.replaceChildren();

  if (message) {
    const bar = notice(kind, message, details, () => {});
    container.append(bar);
  }
}

const actions = document.querySelector(".actions");

/**
 * Sets how far the sticky bottom section hangs below the window. The button and as many whole bars as fit in a
 * quarter of the window stay in view, and the rest come into view by scrolling to the end of the page. CSS cannot
 * express this offset.
 */
function placeActions() {
  const top = actions.getBoundingClientRect().top;
  const height = actions.offsetHeight;
  const limit = window.innerHeight * 0.25;

  // How much of the section is needed to show each bar, with a margin below it that is no wider than any gap.
  const ends = [...actions.querySelectorAll(".notice")].map(bar => bar.getBoundingClientRect().bottom - top + 12);

  // A first bar too tall for the limit, such as a long list of files, is cut off at the limit.
  const shown = height <= limit ? height : ends.findLast(end => end <= limit) ?? limit;

  actions.style.bottom = `${Math.min(0, shown - height)}px`;
}

// Runs whenever bars are added or removed, or their text wraps differently.
new ResizeObserver(placeActions).observe(actions);
window.addEventListener("resize", placeActions);

/** Creates the card for one icon, wires up its fields and appends it to the pack. */
function addIcon({ bytes, warnings, name, id, background }) {
  const element = template.content.firstElementChild.cloneNode(true);
  const icon = {
    bytes,
    warnings,
    element,
    url: URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" })),
    name: element.querySelector(".icon-name"),
    id: element.querySelector(".icon-id"),
    color: element.querySelector(".icon-color"),
    hex: element.querySelector(".icon-hex")
  };

  // Fill in the card from the icon's data.
  element.querySelector(".preview img").src = icon.url;
  icon.name.value = name;
  icon.id.value = id;
  icon.hex.value = background ?? "";
  syncColor(icon);

  if (warnings.length) {
    const text = element.querySelector(".warnings");
    text.hidden = false;
    text.textContent = `Windows will not draw its ${warnings.join(", ")}.`;
  }

  // Picking a color writes it into the HEX field, which is the value that gets saved.
  icon.color.addEventListener("input", () => {
    icon.hex.value = icon.color.value.toUpperCase();
    syncColor(icon);
    changed();
  });

  // Typing a HEX value updates the preview; the form's own input handler records the change.
  icon.hex.addEventListener("input", () => syncColor(icon));

  // Tidy a valid value into #RRGGBB once the user leaves the field.
  icon.hex.addEventListener("blur", () => {
    const color = normalizeColor(icon.hex.value);

    if (color) {
      icon.hex.value = color;
    }
  });

  element.querySelector(".clear").addEventListener("click", () => {
    icon.hex.value = "";
    syncColor(icon);
    changed();
  });

  element.querySelector(".remove").addEventListener("click", () => {
    // Release the preview URL, which would otherwise keep the file in memory.
    URL.revokeObjectURL(icon.url);
    icons.splice(icons.indexOf(icon), 1);
    element.remove();
    changed();
  });

  icons.push(icon);
  list.append(element);

  return icon;
}

/** Applies an icon's background color to its preview and color button. */
function syncColor(icon) {
  const color = normalizeColor(icon.hex.value);
  const preview = icon.element.querySelector(".preview");
  const swatch = icon.color.parentElement;

  preview.style.backgroundColor = color;
  preview.classList.toggle("no-background", !color);
  swatch.style.backgroundColor = color;
  swatch.classList.toggle("set", !!color);

  // The native color input has no empty state, so it is only updated when there is a color.
  if (color) {
    icon.color.value = color.toLowerCase();
  }
}

/** Sets or clears a field's error, showing it only once the field has been touched. */
function setError(input, message) {
  const field = input.closest(".field");
  const visible = !!message && (showAll || touched.has(input));

  input.setCustomValidity(message);
  input.setAttribute("aria-invalid", visible);
  input.classList.toggle("invalid", visible);

  const text = field.querySelector(".error-text");
  text.textContent = visible ? message : "";
}

/** Rebuilds the preview icon list and thumbnail from the current icons. */
function updatePreviewOptions() {
  // The choice is stored on the icon's card, so it survives renaming and removing other icons.
  const selected = icons.find(icon => icon.element.dataset.preview === "true") ?? icons[0];

  previewSelect.replaceChildren(...icons.map((icon, index) => new Option(icon.name.value.trim() || icon.id.value || `Icon ${index + 1}`, String(index))));
  previewSelect.disabled = !icons.length;

  const image = $("preview-image");
  image.hidden = !selected;

  if (selected) {
    previewSelect.value = String(icons.indexOf(selected));
    image.src = selected.url;
    image.parentElement.style.backgroundColor = normalizeColor(selected.hex.value);
    image.parentElement.classList.toggle("no-background", !normalizeColor(selected.hex.value));
  } else {
    image.parentElement.style.backgroundColor = "";
    image.parentElement.classList.remove("no-background");
  }
}

// On input rather than change, so the choice is recorded before the form's input handler revalidates.
previewSelect.addEventListener("input", () => {
  for (const [index, icon] of icons.entries()) {
    icon.element.dataset.preview = String(index === Number(previewSelect.value));
  }
});

// The warnings currently on screen, joined into one string for comparison.
let shownIssues = "";

/** Shows up to four of the remaining issues as warning bars. */
function showIssues(issues) {
  const shown = issues.slice(0, 4);

  if (issues.length > shown.length) {
    shown.push(`And ${issues.length - shown.length} more things to fix.`);
  }

  const key = shown.join("\n");

  // Unchanged bars are left alone, so screen readers do not announce them on every keystroke.
  if (key !== shownIssues) {
    shownIssues = key;
    $("warning-notices").replaceChildren(...shown.map(text => notice("warning", text)));
  }
}

/** Checks the whole pack, updates field errors and warnings, and enables the download only when all is well. */
function validate() {
  const issues = new Set();

  // Shows the message on the field, and adds the matching warning to the list.
  const check = (input, message, label) => {
    setError(input, message);

    if (message) {
      issues.add(label);
    }
  };

  // Pack details.
  const title = $("title");
  check(title, textError(title.value, limits.title, true), title.value.trim() ? "Fix the pack name." : "Give the pack a name.");
  check($("version"), versionError($("version").value.trim()), "Fix the version.");
  check($("author"), textError($("author").value, limits.author, false), "Fix the author.");
  check($("description"), textError($("description").value, limits.description, false), "Fix the description.");
  check($("pack-id"), guidError($("pack-id").value.trim()), "Fix the pack ID.");

  // Limits on the pack as a whole.
  if (!icons.length) {
    issues.add("Add at least one icon.");
  } else if (icons.length > limits.icons) {
    issues.add(`Use ${limits.icons} icons or fewer.`);
  }

  if (icons.reduce((size, icon) => size + icon.bytes.length, 0) > limits.totalBytes) {
    issues.add("The SVG files add up to more than 32 MB.");
  }

  // Count each ID first, so every icon sharing one is flagged.
  const counts = new Map();

  for (const icon of icons) {
    counts.set(icon.id.value, (counts.get(icon.id.value) ?? 0) + 1);
  }

  for (const icon of icons) {
    const label = icon.name.value.trim() || icon.id.value || "an unnamed icon";
    const id = icon.id.value;
    const hex = icon.hex.value.trim();

    check(icon.name, textError(icon.name.value, limits.iconName, true), `Fix the name of ${label}.`);
    check(icon.id, iconIdError(id) || (counts.get(id) > 1 ? "Another icon has this ID." : ""), `Fix the ID of ${label}.`);
    check(icon.hex, hex && !normalizeColor(hex) ? "Use a color such as #2D6BE0." : "", `Fix the background of ${label}.`);
  }

  $("icon-count").textContent = icons.length ? `${icons.length} of ${limits.icons}` : "";
  updatePreviewOptions();
  showIssues([...issues]);
  $("download").disabled = !!issues.size;

  return !issues.size;
}

/** Records an edit: the pack is unsaved again, and any "Saved" message no longer applies. */
function changed() {
  dirty = true;
  setNotice("success");
  validate();
}

// Input events from every field bubble up to the form.
form.addEventListener("input", changed);

// Leaving a field marks it as touched, so its error can show.
form.addEventListener("focusout", event => {
  if (event.target.matches("input")) {
    touched.add(event.target);
    validate();
  }
});

/** A new pack ID, in the uppercase form the editor uses. */
const newPackId = () => crypto.randomUUID().toUpperCase();

// Runs before the form's focusout handler, so validation sees the uppercase value.
$("pack-id").addEventListener("blur", () => {
  $("pack-id").value = $("pack-id").value.trim().toUpperCase();
});

$("new-id").addEventListener("click", () => {
  $("pack-id").value = newPackId();
  changed();
});

/** Identifies artwork by content, so the same SVG is not added twice under another file name. */
const contentKey = bytes => new TextDecoder().decode(bytes).replace(/\r\n/g, "\n").trim();

/** Adds the picked or dropped files as icons, and reports the ones that were skipped. */
async function addFiles(files) {
  const taken = new Set(icons.map(icon => icon.id.value));
  const rejected = [];
  const duplicates = [];
  const count = icons.length;

  for (const file of files) {
    if (!/\.svg$/i.test(file.name)) {
      rejected.push(`${file.name}: only SVG files can be added.`);
      continue;
    }

    if (icons.length >= limits.icons) {
      rejected.push(`${file.name}: a pack holds at most ${limits.icons} icons.`);
      continue;
    }

    try {
      // Checked before reading, so a huge file is never loaded into memory.
      if (file.size > limits.iconBytes) {
        throw new PackError("It is larger than 1 MB.");
      }

      const { bytes, warnings } = checkSvg(new Uint8Array(await file.arrayBuffer()));
      const key = contentKey(bytes);
      const existing = icons.find(icon => contentKey(icon.bytes) === key);

      if (existing) {
        duplicates.push(`${file.name}: same artwork as ${existing.name.value.trim() || existing.id.value}.`);
        continue;
      }

      const id = suggestIconId(file.name, taken);

      taken.add(id);
      addIcon({ bytes, warnings, id, name: suggestIconName(file.name) });
    } catch (e) {
      // PackError means the app would refuse the file; anything else is a bug and should surface.
      if (!(e instanceof PackError)) {
        throw e;
      }

      rejected.push(`${file.name}: ${e.message}`);
    }
  }

  // Adding nothing leaves the pack as it was, so it does not count as an unsaved change.
  if (icons.length > count) {
    changed();
  }

  setNotice("error", rejected.length ? "Some files were not added, because OneLocker would refuse them." : "", rejected);
  setNotice("duplicate", duplicates.length ? "Duplicate icons were skipped." : "", duplicates, "warning");
}

$("add-icons").addEventListener("click", () => $("svg-input").click());

$("svg-input").addEventListener("change", async event => {
  await addFiles([...event.target.files]);

  // Cleared so that picking the same file again still raises a change event.
  event.target.value = "";
});

/** Fills the editor from a pack read from a file. */
function loadPack(pack) {
  fileName = pack.fileName;
  $("editor-title").textContent = "Edit icon pack";
  $("title").value = pack.title;
  $("version").value = pack.version;
  $("author").value = pack.author;
  $("description").value = pack.description;
  $("pack-id").value = pack.id.toUpperCase();

  for (const icon of pack.icons) {
    addIcon(icon).element.dataset.preview = String(icon.id === pack.previewIcon);
  }

  // An existing pack should show any problems straight away.
  showAll = true;

  if (pack.skipped.length) {
    setNotice("error", "Some icons were left out, because OneLocker would refuse them. Downloading saves the pack without them.", pack.skipped);
  }
}

// Files can be dropped anywhere on the icons panel.
blockStrayDrops();
acceptDrop($("icons-panel"), $("dropzone"), addFiles);

// Builds the pack's manifest and archive, and saves it.
form.addEventListener("submit", async event => {
  event.preventDefault();

  if (!validate()) {
    return;
  }

  // Empty optional fields become undefined, which JSON leaves out: the app refuses unexpected values.
  const optional = id => $(id).value.trim() || undefined;
  const preview = icons[Number(previewSelect.value)];
  const manifest = {
    formatVersion: 1,
    id: $("pack-id").value.trim(),
    version: $("version").value.trim(),
    title: $("title").value.trim(),
    description: optional("description"),
    author: optional("author"),
    previewIcon: preview.id.value,
    icons: icons.map(icon => ({
      id: icon.id.value,
      name: icon.name.value.trim(),
      background: normalizeColor(icon.hex.value) || undefined
    }))
  };

  // Each SVG is stored under its icon's ID, which is how the app finds it.
  const archive = await writeZip([
    { name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) },
    ...icons.map(icon => ({ name: `icons/${icon.id.value}.svg`, data: icon.bytes }))
  ]);

  if (archive.length > limits.archiveBytes) {
    setNotice("error", "The pack would be larger than 16 MB, which is more than OneLocker accepts.");

    return;
  }

  // Save the archive through a temporary download link, named after the opened file or the pack's title.
  const safeTitle = manifest.title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "").trim() || "IconPack";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([archive], { type: "application/zip" }));
  link.download = fileName ?? `${safeTitle}.oliconpack`;
  link.click();

  // Released after a delay, so the download has time to start.
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);

  dirty = false;
  setNotice("success", `Saved ${link.download}. In OneLocker, open Settings, then Icon packs, choose Install and pick the file.`);
});

// Start from the pack the chooser page opened, or from an empty one.
$("version").value = "1.0.0";
$("pack-id").value = newPackId();

// The pack is also kept in this history entry, so reloading the page does not lose it.
const opened = history.state?.pack ?? await takeHandOff().catch(() => null);

if (opened) {
  try {
    history.replaceState({ pack: opened }, "");
  } catch {
    // Some browsers limit how much history can hold; only reloading is affected.
  }

  loadPack(opened);
}

validate();
