import { useCallback, useEffect, useRef, useState } from "react";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/**
 * Keeps a draft saved in the database: a moment after the last change, one request at a time and always with the row's version,
 * so nobody's work is overwritten. A failed save keeps the text on screen and is tried again with the next change or `flush`.
 */
export function useAutosave<T>(initial: T, rev: number, save: (data: T, rev: number) => Promise<number>, delay = 900) {
  const [data, setData] = useState(initial);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const version = useRef(rev);
  const waiting = useRef<{ data: T } | null>(null);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saver = useRef(save);
  saver.current = save;

  /** Saves what is waiting. False when it could not be saved. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const next = waiting.current;
      if (!next) return true;
      waiting.current = null;
      setState("saving");
      try {
        version.current = await saver.current(next.data, version.current);
        setState(waiting.current ? "dirty" : "saved");
        setError("");
        return true;
      } catch (e) {
        waiting.current ??= next;
        setState("error");
        setError(e instanceof Error ? e.message : "Error");
        return false;
      }
    });
    return chain.current;
  }, []);
  const change = useCallback((next: T) => {
    setData(next);
    waiting.current = { data: next };
    setState("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }, [delay, flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (waiting.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    // Leaving the page inside the app also saves what was waiting.
    return () => { window.removeEventListener("beforeunload", warn); if (waiting.current) void flush(); };
  }, [flush]);
  return { data, change, flush, state, error, unsaved: () => !!waiting.current };
}
