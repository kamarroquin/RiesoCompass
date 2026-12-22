import { createContext } from "react";

/** Risk analysts read the catalogs; only administrators change them (the database enforces it). */
export const ReadOnly = createContext(false);
