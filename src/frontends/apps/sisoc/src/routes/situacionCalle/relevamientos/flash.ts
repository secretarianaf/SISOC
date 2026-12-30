/**
 * One-shot snackbar handed across a full-page navigation (the app has no client router).
 * The screen that acts (save, delete, close) calls `setFlash` right before `navigation.assign`;
 * the destination screen calls `takeFlash` once on mount and shows it with `useNotify`.
 * When a flash is taken, the destination ignores the server `messages` of that load, so the
 * doc's snackbar text replaces the legacy queued message instead of duplicating it.
 */
export type Flash = { message: string; severity: "success" | "info" | "error" };

const KEY = "sisoc.situacionCalle.flash";

// The taken value is cached for the rest of this page load, so a StrictMode double mount
// sees the same flash; a full-page navigation starts a fresh module.
let taken: Flash | null | undefined;

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function setFlash(flash: Flash): void {
  storage()?.setItem(KEY, JSON.stringify(flash));
}

export function takeFlash(): Flash | null {
  if (taken === undefined) taken = readFlash();
  return taken;
}

/** Tests only: forget the cached flash between renders of the same module. */
export function resetFlashForTests(): void {
  taken = undefined;
}

function readFlash(): Flash | null {
  const store = storage();
  const raw = store?.getItem(KEY);
  if (!store || !raw) return null;
  store.removeItem(KEY);
  try {
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === "object" &&
      typeof (value as Flash).message === "string" &&
      ["success", "info", "error"].includes((value as Flash).severity)
    ) {
      return value as Flash;
    }
  } catch {
    // Corrupt value: drop it.
  }
  return null;
}
