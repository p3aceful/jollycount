/**
 * The next Christmas Eve (24 December, 00:00 local time) seen from `now`.
 * Once that moment has passed, it rolls over to next year's.
 */
export const getChristmasEve = (now: Date = new Date()) => {
  const christmasEve = new Date(now.getFullYear(), 11, 24); // Month is 0-based
  if (now > christmasEve) {
    christmasEve.setFullYear(christmasEve.getFullYear() + 1);
  }
  return christmasEve;
};
