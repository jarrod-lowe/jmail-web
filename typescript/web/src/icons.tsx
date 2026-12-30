/** The lines of each icon, in a box of 24 by 24. They take the colour of the words beside them. */
const LINES = {
  archive: "M3.5 5h17v4h-17zM5 9v11h14V9M10 13h4",
  desk: "M3 5h18v11H3zM9 20h6M12 16v4",
  listen:
    "M4 15v-3a8 8 0 0116 0v3M4 14h3v6H5.5A1.500 1.500 0 014 18.500zM20 14h-3v6h1.500a1.500 1.500 0 001.500-1.500z",
  menu: "M4 6.5h16M4 12h16M4 17.5h16",
  move: "M4 5h16v14H4zM9.5 5v14M14.7 5v14",
  now: "M4 13.5V20h16v-6.5M4 13.500L6.500 5h11L20 13.500M4 13.500h5l1 2.500h4l1-2.500h5",
  refresh: "M19.5 12a7.500 7.500 0 11-2.300-5.400L20 9.300M20 4.500v4.800h-4.800",
  think: "M9 18h6M10 21h4M8.500 15a6.500 6.500 0 117 0v1h-7z",
};
const lines = new Map(Object.entries(LINES));

/** One icon, or nothing if there is none of that name. What it means is in words beside it, or on its button. */
export function Icon({ name }: { name: string }) {
  const path = lines.get(name);
  return path === undefined ? null : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
