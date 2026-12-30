import type { ReactNode } from "react";

/** The band at the top of the page, with the app's name, and perhaps buttons. */
export function Band({ children }: { children?: ReactNode }) {
  return (
    <header>
      <div className="bar">
        <div className="brand">jmail</div>
        {children}
      </div>
    </header>
  );
}

export function Button({
  onPress,
  quiet = false,
  children,
}: {
  onPress: () => void;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <button type="button" className={quiet ? "link" : "btn"} onClick={onPress}>
      {children}
    </button>
  );
}
