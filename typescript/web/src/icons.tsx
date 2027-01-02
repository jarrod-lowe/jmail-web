/** The lines of each icon, in a box of 24 by 24. They take the colour of the words beside them. */
const LINES = {
  all: "M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.500L12 17l8.500-4.500M3.500 16.500L12 21l8.500-4.500",
  archive: "M3.5 5h17v4h-17zM5 9v11h14V9M10 13h4",
  back: "M15 5l-7 7 7 7",
  day: "M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4",
  close: "M5 5l14 14M19 5L5 19",
  desk: "M3 5h18v11H3zM9 20h6M12 16v4",
  down: "M5 9l7 7 7-7",
  filter:
    "M4 8h9M19 8h1M4 16h1M11 16h9M13 8a3 3 0 106 0 3 3 0 00-6 0M5 16a3 3 0 106 0 3 3 0 00-6 0",
  flag: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z",
  // A broom, as the app calls this place Sweep.
  inbox: "M12 3v8M8.500 11h7l3 9.500h-13zM10 15.500l-.5 5M14 15.500l.5 5",
  listen:
    "M4 15v-3a8 8 0 0116 0v3M4 14h3v6H5.5A1.500 1.500 0 014 18.500zM20 14h-3v6h1.500a1.500 1.500 0 001.500-1.500z",
  mail: "M3.500 6h17v12.500h-17zM3.500 7l8.500 6.500L20.500 7",
  menu: "M4 6.5h16M4 12h16M4 17.5h16",
  move: "M4 5h16v14H4zM9.5 5v14M14.7 5v14",
  now: "M4 13.5V20h16v-6.5M4 13.500L6.500 5h11L20 13.500M4 13.500h5l1 2.500h4l1-2.500h5",
  // What a type of message that you write for yourself can ask for, such as a note.
  pen: "M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14 6.500l3.500 3.500",
  plus: "M12 5v14M5 12h14",
  refresh: "M19.5 12a7.500 7.500 0 11-2.300-5.400L20 9.300M20 4.500v4.800h-4.800",
  search: "M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13M15.300 15.300L20.500 20.500",
  some: "M5.500 12h13",
  spam: "M8 3.500h8l4.500 4.500v8L16 20.500H8L3.500 16V8zM12 8v5M12 16.300v.1",
  tag: "M4 4.500h8l8.500 8.500-7.500 7.500L4 12zM8 8.500h.1",
  think: "M9 18h6M10 21h4M8.500 15a6.500 6.500 0 117 0v1h-7z",
  tick: "M4 12.500l5.500 5.500L20 6.500",
  trash: "M4 6.500h16M9 6.500V4h6v2.500M6 6.500l1 14h10l1-14",
  up: "M5 15l7-7 7 7",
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
