import { useRef, useState } from "react";
import type { Message } from "./core";
import { type File, kind, opens, size } from "./file";
import { visible } from "./names";

/** Gets links to files of one message. */
export type GetLinks = (files: string[]) => Promise<(string | undefined)[]>;

/** The files that somebody attached. */
export function Files({
  message: { files, fileCount },
  getLinks,
}: {
  message: Message;
  getLinks: GetLinks;
}) {
  const attached = files.filter(({ role }) => role === "attachment");
  return (
    <>
      {attached.length > 0 && (
        <ul className="files" aria-label="Files">
          {attached.map((file) => (
            <Row key={file.id} file={file} getLinks={getLinks} />
          ))}
        </ul>
      )}
      {/* Core lists no more than 100. */}
      {fileCount > files.length && (
        <p className="quiet">This message has more files than are listed here.</p>
      )}
    </>
  );
}

function Row({ file, getLinks }: { file: File; getLinks: GetLinks }) {
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The state changes only with the next drawing, and two presses can come before it.
  const busy = useRef(false);

  const press = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setWaiting(true);
    setProblem(undefined);
    setProblem(await get(file, getLinks));
    setWaiting(false);
    busy.current = false;
  };
  const { name } = file;
  return (
    <li>
      <button type="button" aria-busy={waiting} onClick={() => void press()}>
        <span className="name">
          {name !== undefined && visible(name) ? <bdi>{name}</bdi> : "A file with no name"}
        </span>{" "}
        <span className="kind">{waiting ? "Loading…" : `${kind(file)}, ${size(file.size)}`}</span>
      </button>
      {problem !== undefined && <p role="alert">{problem}</p>}
    </li>
  );
}

/** Opens or saves a file, with a new link each time, as they soon end. It gives what went wrong. */
async function get(file: File, getLinks: GetLinks): Promise<string | undefined> {
  const inTab = opens(file);
  // Before there is a link, as a browser lets a page open a tab only right after a press.
  const tab = inTab ? window.open("", "_blank") : null;
  if (inTab && !tab) {
    return "Your browser stopped the new tab. Let this site open them, and press the file again.";
  }
  if (tab) {
    tab.opener = null;
  }
  let link: string | undefined;
  try {
    [link] = await getLinks([file.id]);
  } catch {
    tab?.close();
    return "Couldn’t get this file. Press it to try again.";
  }
  if (link === undefined) {
    tab?.close();
    return "This file isn’t there any more.";
  }
  if (tab) {
    tab.location.replace(link);
  } else {
    save(link);
  }
  return undefined;
}

/** Core has the browser save what is at this link, so the page stays. */
function save(link: string): void {
  const anchor = document.createElement("a");
  anchor.href = link;
  anchor.rel = "noopener noreferrer";
  anchor.click();
}
