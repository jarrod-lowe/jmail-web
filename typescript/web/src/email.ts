/** What the app has to know of an email's HTML before it shows it. */
export interface Traits {
  /** The files that came with it that are pictures in it, by their IDs. */
  attached: string[];
  /** It has pictures that are somewhere else. */
  remote: boolean;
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
    attached: [...new Set(all("img[data-file]").map((one) => one.getAttribute("data-file") ?? ""))],
    remote: all("img[data-remote-src]").some((one) => remoteAddress(one) !== undefined),
    paper: coloured && !DARK.test(sheet),
  };
}

/** Where a remote picture is, if it is on the web. Always by https, as the page would refuse the other. */
export function remoteAddress(picture: Element): string | undefined {
  const url = URL.parse(picture.getAttribute("data-remote-src") ?? "");
  if (url?.protocol === "http:") {
    url.protocol = "https:";
  }
  return url?.protocol === "https:" ? url.href : undefined;
}
