import type { Message } from "./core";

export type File = Message["files"][number];

/** What core lets a browser open. It sends anything else to be saved, as a page or a drawing can hold a script. */
const OPENS = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"]);

export function opens({ mediaType }: File): boolean {
  return OPENS.has(mediaType.toLowerCase());
}

/** Media types whose names say little to people. */
const KINDS: Record<string, string> = { "text/plain": "TXT", "message/rfc822": "EML" };

/** A short word for what a file is: how its name ends, or what its sender said. */
export function kind({ name = "", mediaType }: File): string {
  const type = mediaType.toLowerCase();
  const [, ending] = /\.(\d*[a-z][a-z\d]{0,4})$/i.exec(name.trim()) ?? [];
  // Such as the "svg" of image/svg+xml.
  const [, short] = /^[a-z]+\/([a-z\d]{2,5})(?:\+[a-z]+)?$/.exec(type) ?? [];
  return ending?.toUpperCase() ?? KINDS[type] ?? short?.toUpperCase() ?? "File";
}

/** How big a file is, as phones and Macs count it: 1000 bytes to a KB. */
export function size(bytes: number): string {
  const kilobytes = Math.ceil(bytes / 1000);
  if (kilobytes < 1000) {
    return `${kilobytes} KB`;
  }
  const megabytes = bytes / 1_000_000;
  return `${megabytes < 9.95 ? Number(megabytes.toFixed(1)) : Math.round(megabytes)} MB`;
}
