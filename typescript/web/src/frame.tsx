import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { remoteAddress, traits } from "./email";

/** Which of an email's pictures to show. */
export interface Pictures {
  /** The links to those that came with it, by the IDs of their files. */
  links: ReadonlyMap<string, string>;
  /** Those that are somewhere else too. */
  remote: boolean;
}

/**
 * An email's HTML, sealed. The frame shows /email.html, whose own limits let nothing load, or
 * /email-pictures.html, which lets pictures load. No script can run in it, as the sandbox never has allow-scripts.
 * With allow-same-origin the app can write in it and measure it. Other pictures take another frame, with a key of
 * its own: another address in this one would be a step for the Back button.
 */
export function EmailFrame({
  html,
  pictures,
  height,
  isNext = false,
  title,
  onShown,
  onFailed,
}: {
  html: string;
  pictures: Pictures;
  /** How high the email is, or 0 at first. The next frame starts with it, so that the page doesn't jump. */
  height: RefObject<number>;
  /** It is in the place of another, so it doesn't fade in. */
  isNext?: boolean;
  title: string;
  onShown: () => void;
  /** The frame isn't as it should be, so nothing was put in it. */
  onFailed: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stop = useRef<() => void>(undefined);
  const { paper } = useMemo(() => traits(html), [html]);
  useEffect(() => () => stop.current?.(), []);
  useLayoutEffect(() => {
    if (frame.current && height.current > 0) {
      frame.current.style.height = `${height.current}px`;
    }
  }, [height]);

  const loaded = () => {
    // It can load once more only if something in it went elsewhere, and the email has no place there.
    if (!frame.current || stop.current) {
      return;
    }
    stop.current = fill(frame.current, { html, pictures, paper, height });
    if (stop.current) {
      onShown();
    } else {
      onFailed();
    }
  };
  return (
    <iframe
      ref={frame}
      className={isNext ? "email again" : "email"}
      title={title}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      src={pictures.remote || pictures.links.size > 0 ? "/email-pictures.html" : "/email.html"}
      onLoad={loaded}
    />
  );
}

/** Puts the email in the frame, and keeps the frame as high as it. What it returns stops that. */
function fill(
  frame: HTMLIFrameElement,
  {
    html,
    pictures,
    paper,
    height,
  }: { html: string; pictures: Pictures; paper: boolean; height: RefObject<number> },
): (() => void) | undefined {
  const page = frame.contentDocument;
  const body = page?.querySelector<HTMLElement>("body#email");
  if (!page || !body) {
    return undefined;
  }
  const dress = () => wear(page.documentElement, paper);
  dress();
  if (!pictures.remote && pictures.links.size > 0) {
    narrow(page, pictures.links);
  }
  // Nothing in a template loads, so all is right before anything can.
  const email = page.createElement("template");
  email.innerHTML = html;
  // Core's HTML says this already. Without it, a page that opens could get hold of this one.
  for (const link of email.content.querySelectorAll("a, area")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
  // Core's HTML has none of these. One could say where the pictures are shown, or fetch something as a picture.
  for (const one of email.content.querySelectorAll("meta, link")) {
    one.remove();
  }
  for (const picture of email.content.querySelectorAll("img")) {
    show(picture, pictures);
  }
  body.append(page.importNode(email.content, true));

  const fit = follow(frame, body, height);
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(body);
  // No key that is pressed in the frame is heard outside it, so the frame passes it on.
  const passOn = (event: KeyboardEvent) => {
    if (!frame.dispatchEvent(new KeyboardEvent(event.type, event))) {
      event.preventDefault();
    }
  };
  page.addEventListener("keydown", passOn);
  // The build makes each colour of the theme the one for light or for dark, so the frame has to be told.
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  dark.addEventListener("change", dress);
  return () => {
    observer.disconnect();
    page.removeEventListener("keydown", passOn);
    dark.removeEventListener("change", dress);
  };
}

/**
 * Lets pictures come only from where these links lead. A page keeps to all the limits that it has, so this only adds.
 * It says it all again, as a browser goes by the default for what may be fetched ahead of its use.
 */
function narrow(page: Document, links: Pictures["links"]): void {
  const from = new Set([...links.values()].map((link) => new URL(link).origin));
  const limits = page.createElement("meta");
  limits.httpEquiv = "Content-Security-Policy";
  limits.content = `default-src 'none'; style-src 'unsafe-inline'; img-src ${["data:", ...from].join(" ")}`;
  page.head.append(limits);
}

/** Gives a picture its address, if it may show. If not, only the words that stand for it do, without a broken picture. */
function show(picture: HTMLImageElement, { links, remote }: Pictures): void {
  picture.setAttribute("referrerpolicy", "no-referrer");
  // One that waits to be scrolled to would change the email's height then.
  picture.removeAttribute("loading");
  const address =
    links.get(picture.getAttribute("data-file") ?? "") ??
    (remote ? remoteAddress(picture) : undefined);
  if (address !== undefined) {
    picture.src = address;
  } else if (!picture.hasAttribute("src")) {
    const words = picture.ownerDocument.createElement("span");
    words.className = picture.className;
    words.style.cssText = picture.style.cssText;
    words.textContent = picture.alt;
    picture.replaceWith(words);
  }
}

/** Gives the frame's page the look of the app, or of paper. The email's own styles go over it. */
function wear({ style, classList }: HTMLElement, paper: boolean): void {
  const theme = getComputedStyle(document.documentElement);
  const put = (property: string, name: string) =>
    style.setProperty(property, theme.getPropertyValue(name).trim());
  style.setProperty("color-scheme", paper ? "only light" : "light dark");
  put("background-color", paper ? "--paper" : "--card");
  put("color", paper ? "--paper-ink" : "--ink");
  put("font-family", "--font");
  put("line-height", "--text-line");
  classList.toggle("paper", paper);
}

/** Gives what sets the frame's height, to call whenever what is in it changes. */
function follow(frame: HTMLIFrameElement, body: HTMLElement, kept: RefObject<number>): () => void {
  const needs = (height: number) => {
    frame.style.height = `${height}px`;
    return Math.ceil(body.getBoundingClientRect().height);
  };
  let height = kept.current;
  let width = 0;
  /** The email's height goes by the frame's, so following it could go on for ever. */
  let chasing = false;
  return () => {
    const same = frame.clientWidth === width;
    if (same && (chasing || Math.ceil(body.getBoundingClientRect().height) === height)) {
      return;
    }
    width = frame.clientWidth;
    ({ height, chasing } = settle(needs, height === 0 || chasing ? window.innerHeight : height));
    frame.style.height = `${height}px`;
    kept.current = height;
  };
}

/**
 * Finds the height for a frame. `needs` gives how high what is in it is, in a frame of a height, and `start` is
 * the first to try. Part of an email can be as high as the frame, or twice as high. Then no height fits, and
 * this gives the one that leaves less to scroll.
 */
export function settle(
  needs: (height: number) => number,
  start: number,
): { height: number; chasing: boolean } {
  const height = needs(start);
  const then = needs(height);
  if (then === height) {
    return { height, chasing: false };
  }
  const better = then > height && then - height < height - start;
  return { height: better ? height : start, chasing: true };
}
