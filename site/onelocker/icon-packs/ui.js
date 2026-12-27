// Shared by the icon pack pages: notification bars and file drops.

/**
 * Builds a notification bar like the app's InfoBar: kind is "error", "warning" or "success".
 * Passing onClose adds a dismiss button.
 */
export function notice(kind, message, details = [], onClose) {
  const bar = document.createElement("div");
  const body = document.createElement("div");

  // Text is set through textContent, never as HTML, since messages include file and icon names.
  bar.className = `notice ${kind}`;
  body.append(Object.assign(document.createElement("p"), { textContent: message }));

  if (details.length) {
    const items = document.createElement("ul");
    items.append(...details.map(detail => Object.assign(document.createElement("li"), { textContent: detail })));
    body.append(items);
  }

  bar.append(body);

  if (onClose) {
    const close = Object.assign(document.createElement("button"), { type: "button", className: "close", textContent: "\u00d7", title: "Dismiss" });
    close.setAttribute("aria-label", "Dismiss");
    close.addEventListener("click", () => {
      bar.remove();
      onClose();
    });
    bar.append(close);
  }

  return bar;
}

/** Stops a file dropped outside a drop area from being opened by the browser, which would leave the page. */
export function blockStrayDrops() {
  for (const type of ["dragover", "drop"]) {
    window.addEventListener(type, event => event.preventDefault());
  }
}

/** Accepts files dropped on an area, highlighting an element while they are dragged over it. */
export function acceptDrop(area, highlight, handle) {
  // Ignores drags of text or page elements.
  const hasFiles = event => event.dataTransfer?.types.includes("Files");

  area.addEventListener("dragover", event => {
    if (hasFiles(event)) {
      event.preventDefault();
      highlight.classList.add("dragging");
    }
  });

  area.addEventListener("dragleave", event => {
    // Moving between children also fires dragleave, so only react when the drag leaves the area.
    if (!area.contains(event.relatedTarget)) {
      highlight.classList.remove("dragging");
    }
  });

  area.addEventListener("drop", event => {
    event.preventDefault();
    highlight.classList.remove("dragging");
    handle([...event.dataTransfer.files]);
  });
}
