// Password rules shared by the change-password screen and the user list.
export const PASSWORD_MIN = 10;

/** Why a new password typed twice is not accepted (an i18n key), or null. */
export const passwordError = (a: string, b: string): "passwordMin" | "passwordMismatch" | null =>
  a.length < PASSWORD_MIN ? "passwordMin" : a !== b ? "passwordMismatch" : null;

/** Whole days since the password was last changed. */
export const passwordAgeDays = (changedAt: string | null | undefined, now = new Date()): number | null =>
  changedAt ? Math.max(0, Math.floor((now.getTime() - new Date(changedAt).getTime()) / 86_400_000)) : null;

/** The validity typed by the admin: empty = no expiry (null); otherwise whole days from 1 to 3650, or undefined when invalid. */
export function parseValidity(text: string): number | null | undefined {
  const v = text.trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 3650 ? n : undefined;
}
