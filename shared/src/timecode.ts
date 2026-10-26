/**
 * Codes temporels au centième de seconde (§7.4), sans dépendance : « 1:02:03.45 », « 02:03.45 ».
 */

/** Secondes → « h:mm:ss.cc » (heures seulement si nécessaires), arrondi au centième. */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 100));
  const hundredths = total % 100;
  const whole = Math.floor(total / 100);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  const time = `${pad(minutes)}:${pad(rest)}.${pad(hundredths)}`;
  return hours > 0 ? `${hours}:${time}` : time;
}

/**
 * Saisie → secondes : « 1:02:03.45 », « 2:03.4 », « 123.45 » ou « 123,45 ». `undefined` si le
 * texte n'est pas un code temporel valide (minutes et secondes < 60 hors premier champ).
 */
export function parseTimecode(text: string): number | undefined {
  const value = text.trim().replace(',', '.');
  const match = /^(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d{1,3})?)$/.exec(value);
  if (!match) return undefined;
  const [, first, second, last = '0'] = match;
  const seconds = Number(last);
  let hours = 0;
  let minutes = 0;
  if (first !== undefined && second !== undefined) {
    hours = Number(first);
    minutes = Number(second);
  } else if (first !== undefined) {
    minutes = Number(first);
  }
  const hasMinutes = first !== undefined;
  if (hasMinutes && seconds >= 60) return undefined;
  if (first !== undefined && second !== undefined && minutes >= 60) return undefined;
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 100) / 100;
}
