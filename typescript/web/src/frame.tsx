import { useEffect, useMemo, useRef } from "react";
import { traits } from "./email";

/**
 * An email's HTML, sealed. The frame shows /email.html, whose own limits let nothing load. No script can run
 * in it, as the sandbox never has allow-scripts. With allow-same-origin the app can write in it and measure it.
 */
export function EmailFrame({
  html,
  title,
  onShown,
  onFailed,
}: {
  html: string;
  title: string;
  onShown: () => void;
  /** The frame isn't as it should be, so nothing was put in it. */
  onFailed: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stop = useRef<() => void>(undefined);
  const { paper } = useMemo(() => traits(html), [html]);
  useEffect(() => () => stop.current?.(), []);

  const loaded = () => {
    // It can load once more only if something in it went elsewhere, and the email has no place there.
    if (!frame.current || stop.current) {
      return;
    }
    stop.current = fill(frame.current, html, paper);
    if (stop.current) {
      onShown();
    } else {
      onFailed();
    }
  };
  return (
    <iframe
      ref={frame}
      className="email"
      title={title}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      src="/email.html"
      onLoad={loaded}
    />
  );
}

/** Puts the email in the frame, and keeps the frame as high as it. What it returns stops that. */
function fill(frame: HTMLIFrameElement, html: string, paper: boolean): (() => void) | undefined {
  const page = frame.contentDocument;
  const body = page?.querySelector<HTMLElement>("body#email");
  if (!page || !body) {
    return undefined;
  }
  const dress = () => wear(page.documentElement, paper);
  dress();
  body.innerHTML = html;
  // Core's HTML says this already. Without it, a page that opens could get hold of this one.
  for (const link of body.querySelectorAll("a, area")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }

  const fit = follow(frame, body);
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(body);
  // The build makes each colour of the theme the one for light or for dark, so the frame has to be told.
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  dark.addEventListener("change", dress);
  return () => {
    observer.disconnect();
    dark.removeEventListener("change", dress);
  };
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
function follow(frame: HTMLIFrameElement, body: HTMLElement): () => void {
  const needs = (height: number) => {
    frame.style.height = `${height}px`;
    return Math.ceil(body.getBoundingClientRect().height);
  };
  let height = 0;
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
