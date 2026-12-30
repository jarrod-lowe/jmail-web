/** Shows the placeholder in the element, until there is an app. */
export function show(root: Element): void {
  const title = document.createElement("h1");
  title.textContent = "jmail";
  const text = document.createElement("p");
  text.textContent = "Nothing here yet.";
  root.replaceChildren(title, text);
}
