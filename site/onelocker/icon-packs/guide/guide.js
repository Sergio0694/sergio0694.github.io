// Colors the JSON samples and adds a copy button to every code block.

/** Wraps JSON keys, strings, literals and numbers in spans that the stylesheet colors. */
function highlight(code) {
  const source = code.textContent;

  // A string followed by a colon is a key.
  const tokens = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?/g;
  const nodes = [];
  let last = 0;

  // Keep the text between matches as is, so the sample copies exactly.
  for (const match of source.matchAll(tokens)) {
    const [token, string, colon, literal] = match;
    const span = document.createElement("span");

    span.className = string ? (colon ? "key" : "string") : literal ? "literal" : "number";
    span.textContent = string ?? token;
    nodes.push(source.slice(last, match.index), span, colon ?? "");
    last = match.index + token.length;
  }

  code.replaceChildren(...nodes, source.slice(last));
}

for (const block of document.querySelectorAll(".code")) {
  const code = block.querySelector("code");
  const button = document.createElement("button");

  if (code.classList.contains("json")) {
    highlight(code);
  }

  button.type = "button";
  button.className = "button copy";
  button.textContent = "Copy";

  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(code.textContent);

    // Confirm briefly, then restore the label.
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 1500);
  });

  block.append(button);
}
