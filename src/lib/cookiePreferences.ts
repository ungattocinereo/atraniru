export type CookiePreference = 'essential' | 'optional';
export const preferenceKey = 'atrani-cookie-preference';
export const preferenceChanged = 'atrani:cookie-preference';

let temporaryChoice: CookiePreference | null | undefined;

export function getCookiePreference(): CookiePreference | null {
  if (temporaryChoice !== undefined) return temporaryChoice;
  try {
    const saved = localStorage.getItem(preferenceKey);
    return saved === 'essential' || saved === 'optional' ? saved : null;
  } catch {
    return null;
  }
}

export function setCookiePreference(choice: CookiePreference | null): void {
  try {
    if (choice === null) localStorage.removeItem(preferenceKey);
    else localStorage.setItem(preferenceKey, choice);
    temporaryChoice = undefined;
  } catch {
    temporaryChoice = choice;
  }
  window.dispatchEvent(new Event(preferenceChanged));
}
