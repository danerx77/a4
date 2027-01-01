type Handler = (at?: { docId: string; index: number }) => void;

let handler: Handler | null = null;

export function registerPicker(fn: Handler | null) {
  handler = fn;
}

/** Opens the native file dialog. With `at` the chosen pages are inserted into that document. */
export function pickFiles(at?: { docId: string; index: number }) {
  handler?.(at);
}
