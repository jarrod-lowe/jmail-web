import { createRoot } from "react-dom/client";
import { App } from "./app";
import { createSession } from "./session";

const root = document.querySelector("#app");
if (!root) {
  throw new Error("index.html has no element with the id app");
}
const session = createSession(document, {
  fetch: (...request) => fetch(...request),
  localStorage,
  sessionStorage,
  locks: navigator.locks,
  location,
  history,
  events: window,
});
createRoot(root).render(<App session={session} />);
void session.open();
