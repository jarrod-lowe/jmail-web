import type { Browser } from "./login";

/** That the user turned the keyboard shortcuts off in this browser. It says nothing of anybody, so it outlives the login. */
const OFF = "jmail.keysOff";

/** Whether the keyboard shortcuts are on. They are until the user turns them off. */
export interface KeysSwitch {
  isOn: () => boolean;
  turn: (isOn: boolean) => void;
}

export function openKeysSwitch(storage: Browser["localStorage"]): KeysSwitch {
  let isOn = true;
  try {
    isOn = storage.getItem(OFF) === null;
  } catch {
    // Then it can't keep the choice either.
  }
  return {
    isOn: () => isOn,
    turn: (next) => {
      isOn = next;
      try {
        if (next) {
          storage.removeItem(OFF);
        } else {
          storage.setItem(OFF, "yes");
        }
      } catch {
        // Then it is only until the app is opened again.
      }
    },
  };
}
