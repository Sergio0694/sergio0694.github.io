// The rules OneLocker applies when a pack is installed, so the editor only produces packs the app accepts.
// The source of truth is the app's docs\ICON-PACKS.md and IconPackReader; keep this file in step with them.

/** Size and count limits, in bytes unless the name says otherwise; the text fields are in characters. */
export const limits = {
  archiveBytes: 16 * 1024 * 1024,
  entries: 1024,
  manifestBytes: 256 * 1024,
  iconBytes: 1024 * 1024,
  totalBytes: 32 * 1024 * 1024,
  icons: 512,
  title: 64,
  description: 256,
  author: 64,
  iconName: 64,
  iconId: 64,
  elements: 4096,
  pathData: 64 * 1024
};

const iconIdPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;

// Icon IDs become file names, so Windows device names are refused, including before a dot.
const reservedPattern = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/;
const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Control characters and bidirectional marks, which could make a name display misleadingly.
const hiddenCharacters = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e]/;

/** Returns the value as #RRGGBB, accepting a missing '#', or an empty string when it is not a color. */
export function normalizeColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());

  return match ? `#${match[1].toUpperCase()}` : "";
}

// Each check below returns an error message, or an empty string when the value is acceptable.

/** Checks a name, author or description. */
export function textError(value, maxLength, required) {
  const trimmed = value.trim();

  if (!trimmed) {
    return required ? "Required." : "";
  }

  if (trimmed.length > maxLength) {
    return `Use ${maxLength} characters or fewer.`;
  }

  return hiddenCharacters.test(trimmed) ? "Remove the hidden or control characters." : "";
}

/** Checks a version: the app parses two to four numbers, each of which must fit in a 32-bit integer. */
export function versionError(value) {
  if (!value) {
    return "Required.";
  }

  return /^\d+(\.\d+){1,3}$/.test(value) && value.split(".").every(part => Number(part) <= 2147483647)
    ? ""
    : "Use two to four numbers separated by dots, such as 1.0.0.";
}

/** Checks a pack ID, which must be a hyphenated GUID other than all zeros. */
export function guidError(value) {
  return guidPattern.test(value) && !/^[0-]+$/.test(value) ? "" : "Enter a valid GUID.";
}

/** Checks an icon ID. Uniqueness is checked by the editor, which can see the other icons. */
export function iconIdError(value) {
  if (!value) {
    return "Required.";
  }

  if (!iconIdPattern.test(value)) {
    return "Use lowercase letters, digits, '.', '_' or '-', starting with a letter or digit.";
  }

  return reservedPattern.test(value) ? "This is a reserved Windows name." : "";
}

/** Suggests an icon ID from a file name, unique among the IDs already taken. */
export function suggestIconId(fileName, taken) {
  // Strip accents, lowercase, and replace anything else not allowed with a dash. The length leaves room for a suffix.
  let base = fileName.replace(/\.svg$/i, "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+|[-.]+$/g, "").slice(0, limits.iconId - 4) || "icon";

  if (reservedPattern.test(base)) {
    base = `icon-${base}`;
  }

  let id = base;

  // Add -2, -3 and so on until the ID is free.
  for (let n = 2; taken.has(id); n++) {
    id = `${base}-${n}`;
  }

  return id;
}

/** Suggests a display name from a file name, such as "Old editor icon" for old_editor-icon.svg. */
export function suggestIconName(fileName) {
  const words = fileName.replace(/\.svg$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const name = words ? words[0].toUpperCase() + words.slice(1) : "Icon";

  return name.slice(0, limits.iconName);
}

const svgNamespace = "http://www.w3.org/2000/svg";

// Elements that run, load or play something, which the app refuses.
const forbiddenElements = ["script", "foreignobject", "image", "audio", "video", "iframe", "animate", "animatemotion", "animatetransform", "set", "handler", "listener"];

// Attributes that can hold url(...) references.
const urlAttributes = ["fill", "stroke", "clip-path", "filter", "mask", "marker", "marker-start", "marker-mid", "marker-end", "color", "cursor", "style"];

// Elements Windows does not draw, with the wording used in the warning.
const unsupportedElements = {
  filter: "filter effects",
  mask: "masks",
  pattern: "pattern fills",
  marker: "markers",
  symbol: "symbol definitions",
  text: "text (convert it to paths)",
  tspan: "text (convert it to paths)",
  textPath: "text (convert it to paths)"
};

// Attributes holding lengths, where Windows does not understand em or ex units.
const lengthAttributes = ["width", "height", "x", "y", "r", "rx", "ry", "cx", "cy", "stroke-width", "font-size"];

/** A reason the app would refuse a file, with a message meant for the user. */
export class PackError extends Error {}

/** Decodes SVG bytes, using the byte order mark to detect UTF-16. */
function decodeXml(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";

  return new TextDecoder(encoding).decode(bytes);
}

/** Refuses url(...) references to anything but an element inside the same file. */
function requireLocalUrls(value) {
  for (const [, target] of value.matchAll(/url\(\s*['"]?\s*([^)]*)/gi)) {
    if (!target.startsWith("#")) {
      throw new PackError("It links to something outside the file.");
    }
  }
}

/** Checks a style element. OneLocker applies plain class rules and drops everything else. */
function checkStylesheet(css, warnings) {
  let rest = css;

  // Consume class rules from the start for as long as they are ones the app applies.
  for (;;) {
    const match = /^\s*([^{}]*)\{([^{}]*)\}/.exec(rest);

    if (!match || !match[1].split(",").every(selector => !selector || /^\.[A-Za-z0-9_-]+$/.test(selector.trim()))) {
      break;
    }

    for (const declaration of match[2].split(";")) {
      const colon = declaration.indexOf(":");

      if (colon > 0 && urlAttributes.includes(declaration.slice(0, colon).trim().toLowerCase())) {
        requireLocalUrls(declaration.slice(colon + 1));
      }
    }

    rest = rest.slice(match[0].length);
  }

  // Anything left over will be ignored by the app.
  if (rest.trim()) {
    warnings.add("a complex stylesheet");
  }
}

/**
 * Checks one SVG, returning the bytes to put in the pack and what Windows will not draw.
 * Throws PackError when the app would refuse it.
 */
export function checkSvg(bytes) {
  if (bytes.length > limits.iconBytes) {
    throw new PackError("It is larger than 1 MB.");
  }

  let text = decodeXml(bytes);

  // A plain document type declaration, which many older editors write, is safe to remove; one declaring entities is not.
  const doctype = /<!DOCTYPE[^>[]*>/i;

  if (doctype.test(text)) {
    // The XML declaration goes too, since its encoding may no longer match the re-encoded UTF-8.
    text = text.replace(/^\uFEFF?\s*<\?xml[^>]*\?>/, "").replace(doctype, "");
    bytes = new TextEncoder().encode(text);
  }

  if (/<!DOCTYPE/i.test(text)) {
    throw new PackError("It declares entities in a document type declaration.");
  }

  const document = new DOMParser().parseFromString(text, "image/svg+xml");

  // DOMParser reports malformed XML as a parsererror element rather than throwing.
  if (document.getElementsByTagName("parsererror").length) {
    throw new PackError("It is not a valid SVG file.");
  }

  if (document.createTreeWalker(document, NodeFilter.SHOW_PROCESSING_INSTRUCTION).nextNode()) {
    throw new PackError("It contains a processing instruction.");
  }

  const root = document.documentElement;
  const has = name => !!root.getAttribute(name)?.trim();

  if (root.localName !== "svg" || root.namespaceURI !== svgNamespace) {
    throw new PackError("It is not an SVG image (the svg element needs xmlns=\"http://www.w3.org/2000/svg\").");
  }

  // Without a size the app cannot scale the icon into a tile.
  if (!has("viewBox") && !(has("width") && has("height"))) {
    throw new PackError("It has no viewBox, and no width and height.");
  }

  const elements = [root, ...root.getElementsByTagName("*")];

  if (elements.length > limits.elements) {
    throw new PackError(`It has more than ${limits.elements} elements.`);
  }

  const warnings = new Set();

  for (const element of elements) {
    const name = element.localName;

    if (forbiddenElements.includes(name.toLowerCase())) {
      throw new PackError(`It contains a '${name}' element, which is not allowed.`);
    }

    if (name === "path" && (element.getAttribute("d")?.length ?? 0) > limits.pathData) {
      throw new PackError("It has path data that is too long.");
    }

    if (name === "style") {
      if (element.children.length) {
        throw new PackError("Its style element contains other elements.");
      }

      checkStylesheet(element.textContent, warnings);
    }

    if (Object.hasOwn(unsupportedElements, name)) {
      warnings.add(unsupportedElements[name]);
    }

    for (const attribute of element.attributes) {
      const attributeName = attribute.localName;

      // Any on* attribute is an event handler.
      if (attributeName.length > 2 && attributeName.toLowerCase().startsWith("on")) {
        throw new PackError(`It has an event handler (${attributeName}).`);
      }

      if (attributeName === "href") {
        if (!attribute.value.trim().startsWith("#")) {
          throw new PackError("It links to something outside the file.");
        }
      } else if (urlAttributes.includes(attributeName.toLowerCase())) {
        requireLocalUrls(attribute.value);
      }

      if (attributeName === "filter") {
        warnings.add("filter effects");
      } else if (attributeName === "mask") {
        warnings.add("masks");
      } else if (lengthAttributes.includes(attributeName) && /\d(em|ex)\s*$/i.test(attribute.value)) {
        warnings.add("em or ex lengths");
      }
    }
  }

  return { bytes, warnings: [...warnings] };
}
