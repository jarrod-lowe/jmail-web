import { useEffect, useMemo, useRef, useState } from "react";
import { traits } from "./email";
import type { GetLinks } from "./files";
import { EmailFrame, type Pictures } from "./frame";
import { Button, Failed } from "./parts";

const NONE: Pictures["links"] = new Map();

/**
 * An email's HTML. The pictures that came with it show by themselves, once there are links to them. Those that are
 * somewhere else wait until the user asks.
 */
export function Email({
  html,
  title,
  remote,
  onRemote,
  getLinks,
  onShown,
  onFailed,
}: {
  html: string;
  title: string;
  /** The user asked for the remote pictures. */
  remote: boolean;
  onRemote: () => void;
  getLinks: GetLinks;
  onShown: () => void;
  onFailed: () => void;
}) {
  const has = useMemo(() => traits(html), [html]);
  const waits = has.attached.length > 0;
  const [pictures, setPictures] = useState<Pictures>({ links: NONE, remote: remote && !waits });
  const [failed, setFailed] = useState(false);
  const height = useRef(0);
  const frame = [pictures.remote, ...pictures.links.values()].join(" ");
  const [first] = useState(frame);

  // Again when the user asks for the remote ones, as that takes another frame, and links soon end.
  useEffect(() => {
    if (!waits || failed) {
      return undefined;
    }
    let wanted = true;
    getLinks(has.attached).then(
      (urls) => wanted && setPictures({ links: byFile(has.attached, urls), remote }),
      () => {
        if (wanted) {
          setFailed(true);
          setPictures(({ links }) => ({ links, remote }));
        }
      },
    );
    return () => {
      wanted = false;
    };
  }, [waits, has, getLinks, remote, failed]);

  const askRemote = () => {
    setFailed(false);
    if (!waits) {
      setPictures({ links: NONE, remote: true });
    }
    onRemote();
  };
  return (
    <>
      {has.remote && !remote && (
        <div className="ask">
          <p>Showing pictures tells the sender you opened this.</p>
          <Button onPress={askRemote} quiet>
            Show pictures
          </Button>
        </div>
      )}
      {failed && (
        <Failed what="Couldn’t get this email’s pictures." onAgain={() => setFailed(false)} />
      )}
      <EmailFrame
        key={frame}
        isNext={frame !== first}
        html={html}
        pictures={pictures}
        height={height}
        title={title}
        onShown={onShown}
        onFailed={onFailed}
      />
    </>
  );
}

/** Leaves out the files that have no link. */
function byFile(files: string[], urls: (string | undefined)[]): Pictures["links"] {
  return new Map(
    files.flatMap((file, place) => {
      const url = urls[place];
      return url === undefined ? [] : [[file, url] as const];
    }),
  );
}
