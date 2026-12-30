/** What the app has to know of an email's HTML before it shows it. */
export interface Traits {
  /** It has pictures that the app doesn't show. */
  pictures: boolean;
  /** It chose its colours for white paper, and has no dark version. */
  paper: boolean;
}

// Not the colours of borders. Many replies have a grey line beside what they quote, and nothing else.
const COLOUR =
  /(?:^|[;{\s])(?:background(?:-color)?|color)\s*:(?!\s*(?:none|inherit|initial|unset|transparent|currentcolor)\b)/i;
const DARK = /prefers-color-scheme\s*:\s*dark/i;

export function traits(html: string): Traits {
  // Nothing loads or runs in a document that is made like this.
  const email = new DOMParser().parseFromString(html, "text/html");
  const all = (selector: string) => [...email.querySelectorAll(selector)];
  const sheet = all("style")
    .map((style) => style.textContent)
    .join("\n");
  const coloured =
    all("[bgcolor], [color]").length > 0 ||
    COLOUR.test(sheet) ||
    all("[style]").some((one) => COLOUR.test(one.getAttribute("style") ?? ""));
  return {
    pictures: all("[data-remote-src], [data-file]").length > 0,
    paper: coloured && !DARK.test(sheet),
  };
}
